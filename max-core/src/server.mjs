import http from "node:http";
import { timingSafeEqual } from "node:crypto";
import { existsSync } from "node:fs";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { ApprovalRegistry } from "./approval-registry.mjs";
import { createAuditLogger } from "./audit.mjs";
import { HttpEngineClient } from "./engine-client.mjs";
import { MaxOrchestrator } from "./orchestrator.mjs";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const DEFAULT_CONFIG = path.join(ROOT, "config", "max.json");
const EXAMPLE_CONFIG = path.join(ROOT, "config", "max.example.json");
const CONFIG_PATH = path.resolve(process.env.MAX_CONFIG_PATH || (existsSync(DEFAULT_CONFIG) ? DEFAULT_CONFIG : EXAMPLE_CONFIG));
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
    case "engine_not_configured":\n    case "audit_unavailable": return 503;
    case "engine_error": return 502;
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
    throw new Error("Set MAX_API_TOKEN to a random secret of at least 32 characters.");
  }
  if (!ownerToken || ownerToken.length < 32) {
    throw new Error("Set MAX_OWNER_TOKEN to a separate random secret of at least 32 characters.");
  }

  const config = await loadConfig();
  const engines = new Map();
  const engineStates = new Map();

  for (const [name, engineConfig] of Object.entries(config.engines ?? {})) {
    const bridge = engineConfig.bridge ?? {};
    const baseUrl = bridge.baseUrl;
    const token = bridge.tokenEnv ? process.env[bridge.tokenEnv] : undefined;

    if (engineConfig.enabled && typeof baseUrl === "string" && baseUrl.length > 0) {
      const client = new HttpEngineClient({
        name,
        baseUrl,
        token,
        healthPath: bridge.healthPath ?? "/health",
        executePath: bridge.executePath ?? "/v1/tasks/execute",
        timeoutMs: config.runtime.requestTimeoutMs ?? 120_000,
      });
      engines.set(name, client);
      engineStates.set(name, { configured: true, client });
    } else {
      engineStates.set(name, { configured: false, client: null });
    }
  }

  const approvals = new ApprovalRegistry();
  const audit = createAuditLogger(
    process.env.MAX_AUDIT_PATH || path.join(ROOT, ".max-data", "audit.jsonl"),
  );
  const orchestrator = new MaxOrchestrator({ config, engines, approvals, audit });

  const server = http.createServer(async (request, response) => {
    try {
      const url = new URL(request.url ?? "/", "http://127.0.0.1");

      if (request.method === "GET" && url.pathname === "/health") {
        return sendJson(response, 200, {
          ok: true,
          service: "MAX",
          version: config.max?.version ?? "2.0.0",
        });
      }

      if (request.method === "GET" && url.pathname === "/v1/engines") {
        if (!authorized(request, apiToken)) {
          return sendJson(response, 401, { error: "Unauthorized." });
        }
        const states = await Promise.all(
          [...engineStates.entries()].map(async ([name, state]) => {
            if (!state.client) return { name, configured: false, healthy: false };
            return state.client.health();
          }),
        );
        return sendJson(response, 200, { engines: states });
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

  console.log(`MAX v${config.max?.version ?? "2.0.0"} control plane listening on http://${config.runtime.host}:${config.runtime.port}`);
  console.log(`Configuration: ${CONFIG_PATH}`);
  console.log("Engine bridges are disabled until their local adapter endpoints are configured.");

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
