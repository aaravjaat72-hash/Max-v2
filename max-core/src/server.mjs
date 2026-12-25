import http from "node:http";
import { timingSafeEqual } from "node:crypto";
import { existsSync } from "node:fs";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { ApprovalRegistry } from "./approval-registry.mjs";
import { createAuditLogger } from "./audit.mjs";
import { createIntegratedModuleMap, inspectNativeModules } from "./native-runtime.mjs";
import { MaxOrchestrator } from "./orchestrator.mjs";
import { createMemoryStore } from "./memory-store.mjs";
import { MaxAgentCoordinator } from "./agent-coordinator.mjs";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const DEFAULT_CONFIG = path.join(ROOT, "config", "max.json");
const EXAMPLE_CONFIG = path.join(ROOT, "config", "max.example.json");
const CONFIG_PATH = path.resolve(
  process.env.MAX_CONFIG_PATH || (existsSync(DEFAULT_CONFIG) ? DEFAULT_CONFIG : EXAMPLE_CONFIG),
);
const MAX_BODY_BYTES = 1_000_000;

function safeTokenEqual(expected, supplied) {
  if (typeof expected !== "string" || typeof supplied !== "string") return false;
  const a = Buffer.from(expected, "utf8");
  const b = Buffer.from(supplied, "utf8");
  return a.length === b.length && timingSafeEqual(a, b);
}

function isLoopbackHost(host) {
  return host === "127.0.0.1" || host === "::1" || host === "localhost";
}

function sendJson(response, statusCode, payload) {
  const body = JSON.stringify(payload);
  response.writeHead(statusCode, {
    "content-type": "application/json; charset=utf-8",
    "content-length": Buffer.byteLength(body),
    "cache-control": "no-store",
    "x-content-type-options": "nosniff",
  });
  response.end(body);
}

async function readJsonBody(request) {
  const contentType = String(request.headers["content-type"] ?? "").toLowerCase();
  if (!contentType.startsWith("application/json")) {
    throw Object.assign(new Error("Content-Type must be application/json."), { statusCode: 415 });
  }
  const chunks = [];
  let total = 0;
  for await (const chunk of request) {
    total += chunk.length;
    if (total > MAX_BODY_BYTES) {
      throw Object.assign(new Error("Request body is too large."), { statusCode: 413 });
    }
    chunks.push(chunk);
  }
  try {
    return JSON.parse(Buffer.concat(chunks).toString("utf8"));
  } catch {
    throw Object.assign(new Error("Request body contains invalid JSON."), { statusCode: 400 });
  }
}

function authorized(request, token) {
  const header = request.headers.authorization;
  if (typeof header !== "string" || !header.startsWith("Bearer ")) return false;
  return safeTokenEqual(token, header.slice(7));
}

function mapTaskStatus(status) {
  switch (status) {
    case "completed": return 200;
    case "approval_required": return 202;
    case "busy": return 429;
    case "invalid_task": return 400;
    case "route_not_configured":
    case "module_not_configured":
    case "audit_unavailable": return 503;
    case "module_error":
    case "failed": return 502;
    case "partial": return 207;
    case "invalid_plan": return 400;
    default: return 500;
  }
}

async function loadConfig() {
  const raw = await readFile(CONFIG_PATH, "utf8");
  const config = JSON.parse(raw);
  if (!config.runtime || !isLoopbackHost(config.runtime.host)) {
    throw new Error("MAX API must bind to localhost (127.0.0.1, ::1 or localhost).");
  }
  if (!Number.isInteger(config.runtime.port) || config.runtime.port < 1 || config.runtime.port > 65535) {
    throw new Error("MAX runtime.port must be a valid TCP port.");
  }
  return config;
}

async function main() {
  const apiToken = process.env.MAX_API_TOKEN;
  const ownerToken = process.env.MAX_OWNER_TOKEN;
  if (!apiToken || apiToken.length < 32) {
    throw new Error("Set MAX_API_TOKEN in the root .env file. Run node max.mjs setup first.");
  }
  if (!ownerToken || ownerToken.length < 32) {
    throw new Error("Set MAX_OWNER_TOKEN in the root .env file. Run node max.mjs setup first.");
  }

  const config = await loadConfig();
  const modules = createIntegratedModuleMap(config);
  const approvals = new ApprovalRegistry();
  const audit = createAuditLogger(
    process.env.MAX_AUDIT_PATH ? path.resolve(ROOT, process.env.MAX_AUDIT_PATH) : path.join(ROOT, ".max-data", "audit.jsonl"),
  );
  const memory = createMemoryStore({
    filePath: path.join(ROOT, ".max-data", "memory.jsonl"),
    allowSensitiveFacts: config.memory?.allowSensitiveFacts === true,
    retentionDays: config.memory?.retentionDays ?? 365,
  });
  const orchestrator = new MaxOrchestrator({ config, modules, approvals, audit, memory });
  const coordinator = new MaxAgentCoordinator({
    orchestrator,
    maxChildAgents: config.budgets?.maxChildAgents ?? 4,
    maxConcurrentTasks: config.runtime?.maxConcurrentTasks ?? 3,
  });

  const server = http.createServer(async (request, response) => {
    try {
      const url = new URL(request.url ?? "/", "http://127.0.0.1");

      if (request.method === "GET" && url.pathname === "/health") {
        return sendJson(response, 200, {
          ok: true,
          service: "MAX",
          mode: "unified-local-runtime",
          version: config.max?.version ?? "2.0.0",
        });
      }

      if (request.method === "GET" && ["/v1/modules", "/v1/engines"].includes(url.pathname)) {
        if (!authorized(request, apiToken)) {
          return sendJson(response, 401, { error: "Unauthorized." });
        }
        const modules = await inspectNativeModules(config);
        return sendJson(response, 200, { modules });
      }

      if (request.method === "GET" && url.pathname === "/v1/memory") {
        if (!authorized(request, apiToken)) {
          return sendJson(response, 401, { error: "Unauthorized." });
        }
        const records = await memory.search({
          query: url.searchParams.get("query") ?? "",
          type: url.searchParams.get("type") ?? undefined,
          project: url.searchParams.get("project") ?? undefined,
          limit: Number(url.searchParams.get("limit") ?? 20),
        });
        return sendJson(response, 200, { records });
      }

      if (request.method === "GET" && url.pathname === "/v1/memory/export") {
        if (!authorized(request, ownerToken)) {
          return sendJson(response, 401, { error: "Owner authorization required." });
        }
        const records = await memory.exportAll();
        return sendJson(response, 200, { records });
      }

      if (request.method === "POST" && url.pathname === "/v1/memory") {
        if (!authorized(request, apiToken)) {
          return sendJson(response, 401, { error: "Unauthorized." });
        }
        const body = await readJsonBody(request);
        const record = await memory.remember(body);
        await audit({
          event: "memory_recorded",
          taskId: body.taskId ?? null,
          status: "stored",
        });
        return sendJson(response, 201, { record });
      }

      if (request.method === "DELETE" && url.pathname.startsWith("/v1/memory/")) {
        if (!authorized(request, ownerToken)) {
          return sendJson(response, 401, { error: "Owner authorization required." });
        }
        const id = decodeURIComponent(url.pathname.slice("/v1/memory/".length));
        const deleted = await memory.delete(id, { ownerAuthorized: true });
        if (!deleted) return sendJson(response, 404, { error: "Memory record not found." });
        await audit({ event: "memory_deleted", status: "deleted" });
        return sendJson(response, 200, { deleted: true, id });
      }

      if (request.method === "POST" && url.pathname === "/v1/approvals") {
        if (!authorized(request, ownerToken)) {
          return sendJson(response, 401, { error: "Owner approval token required." });
        }
        const body = await readJsonBody(request);
        const receipt = approvals.create({
          taskId: body.taskId,
          effect: body.effect,
          target: body.target ?? "",
        });
        await audit({
          event: "approval_issued",
          taskId: receipt.taskId,
          effect: receipt.effect,
          status: "issued",
        });
        return sendJson(response, 201, receipt);
      }

      if (request.method === "POST" && url.pathname === "/v1/parallel-tasks") {
        if (!authorized(request, apiToken)) {
          return sendJson(response, 401, { error: "Unauthorized." });
        }
        const body = await readJsonBody(request);
        const result = await coordinator.executeParallel(body);
        return sendJson(response, mapTaskStatus(result.status), result);
      }
      if (request.method === "POST" && url.pathname === "/v1/tasks") {
        if (!authorized(request, apiToken)) {
          return sendJson(response, 401, { error: "Unauthorized." });
        }
        const body = await readJsonBody(request);
        const result = await orchestrator.execute(body);
        return sendJson(response, mapTaskStatus(result.status), result);
      }

      return sendJson(response, 404, { error: "Route not found." });
    } catch (error) {
      const statusCode = Number.isInteger(error?.statusCode) ? error.statusCode : 500;
      return sendJson(response, statusCode, {
        error: statusCode === 500 ? "Internal MAX API error." : error.message,
      });
    }
  });

  server.requestTimeout = config.runtime.requestTimeoutMs ?? 120_000;
  server.headersTimeout = 15_000;
  server.keepAliveTimeout = 5_000;

  await new Promise((resolve, reject) => {
    server.once("error", reject);
    server.listen(config.runtime.port, config.runtime.host, resolve);
  });

  console.log(
    `MAX v${config.max?.version ?? "2.0.0"} local API listening on http://${config.runtime.host}:${config.runtime.port}`,
  );
  console.log("Both source modules are managed locally inside this MAX repository.");

  const shutdown = () => {
    server.close(() => process.exit(0));
    setTimeout(() => process.exit(1), 10_000).unref();
  };
  process.on("SIGINT", shutdown);
  process.on("SIGTERM", shutdown);
}

main().catch((error) => {
  console.error(`MAX startup failed: ${error.message}`);
  process.exitCode = 1;
});
