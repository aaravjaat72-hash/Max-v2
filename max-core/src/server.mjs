import http from "node:http";
import { timingSafeEqual } from "node:crypto";
import { existsSync } from "node:fs";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { ApprovalRegistry } from "./approval-registry.mjs";
import { createAuditLogger } from "./audit.mjs";
import { registerNativeTools } from "./native-tools.mjs";
import { MaxOrchestrator } from "./orchestrator.mjs";
import { createMemoryStore } from "./memory-store.mjs";
import { MaxAgentCoordinator } from "./agent-coordinator.mjs";
import { TaskLedger } from "./task-ledger.mjs";
import { SkillsRegistry } from "./skills-registry.mjs";
import { inspectCapabilities } from "./capability-catalog.mjs";
import { createPlan, executePlan } from "./planner.mjs";
import { createAdvancedMemory } from "./advanced-memory.mjs";
import { MaxToolRegistry } from "./tool-registry.mjs";
import { listAgentRoles } from "./agent-roster.mjs";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const DEFAULT_CONFIG = path.join(ROOT, "config", "max.json");
const EXAMPLE_CONFIG = path.join(ROOT, "config", "max.example.json");
const CONFIG_PATH = path.resolve(
  process.env.MAX_CONFIG_PATH || (existsSync(DEFAULT_CONFIG) ? DEFAULT_CONFIG : EXAMPLE_CONFIG),
);
const MAX_BODY_BYTES = 1_000_000;
const UI_ASSETS = new Map([
  ["/", { file: "index.html", type: "text/html; charset=utf-8" }],
  ["/index.html", { file: "index.html", type: "text/html; charset=utf-8" }],
  ["/app.js", { file: "app.js", type: "text/javascript; charset=utf-8" }],
  ["/styles.css", { file: "styles.css", type: "text/css; charset=utf-8" }]
]);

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
  const approvals = new ApprovalRegistry();
  const audit = createAuditLogger(
    process.env.MAX_AUDIT_PATH ? path.resolve(ROOT, process.env.MAX_AUDIT_PATH) : path.join(ROOT, ".max-data", "audit.jsonl"),
  );
  const memory = createMemoryStore({
    filePath: path.join(ROOT, ".max-data", "memory.jsonl"),
    memoryDir: path.join(ROOT, ".max-data", "memories"),
    allowSensitiveFacts: config.memory?.allowSensitiveFacts === true,
    retentionDays: config.memory?.retentionDays ?? 365,
    memoryCharLimit: config.memory?.memoryCharLimit ?? 2200,
    userCharLimit: config.memory?.userCharLimit ?? 1375
  });
  const advancedMemory = createAdvancedMemory({ store: memory });
  await memory.load();
  const toolRegistry = new MaxToolRegistry({
    approvals,
    audit,
    maxConcurrent: config.tools?.maxConcurrent ?? 4,
    defaultTimeoutMs: config.tools?.defaultTimeoutMs ?? 30_000
  });
  await registerNativeTools({ registry: toolRegistry, config, root: ROOT, memory: advancedMemory, audit });
  toolRegistry.register({
    id: "max.capabilities.list",
    description: "List the selected and MAX-native capabilities of this universal agent.",
    effect: "read_only",
    parameters: { type: "object", properties: {}, additionalProperties: false },
    handler: async () => inspectCapabilities()
  });
  toolRegistry.register({
    id: "max.agents.list",
    description: "List MAX's internal specialist roles and capability permissions.",
    effect: "read_only",
    parameters: { type: "object", properties: {}, additionalProperties: false },
    handler: async () => listAgentRoles()
  });
  const orchestrator = new MaxOrchestrator({
    config, approvals, audit, memory: advancedMemory, toolRegistry
  });
  const coordinator = new MaxAgentCoordinator({
    orchestrator,
    maxChildAgents: config.budgets?.maxChildAgents ?? 4,
    maxConcurrentTasks: config.runtime?.maxConcurrentTasks ?? 3,
  });
  const ledger = new TaskLedger({
    filePath: path.join(ROOT, ".max-data", "task-ledger.jsonl"),
    maxEntries: config.budgets?.maxLedgerEntries ?? 5_000
  });
  await ledger.load();
  const skills = new SkillsRegistry({
    rootPath: path.join(ROOT, ".max-data", "skills-registry"),
    config
  });

  const server = http.createServer(async (request, response) => {
    try {
      const url = new URL(request.url ?? "/", "http://127.0.0.1");

      if (request.method === "GET" && UI_ASSETS.has(url.pathname)) {
        const asset = UI_ASSETS.get(url.pathname);
        const content = await readFile(path.join(ROOT, "max-ui", asset.file));
        response.writeHead(200, {
          "content-type": asset.type,
          "content-length": content.length,
          "cache-control": "no-store",
          "x-content-type-options": "nosniff",
          "referrer-policy": "no-referrer",
          "content-security-policy": "default-src 'self'; base-uri 'none'; form-action 'self'; object-src 'none'; frame-ancestors 'none'"
        });
        return response.end(content);
      }

      if (request.method === "GET" && url.pathname === "/health") {
        return sendJson(response, 200, {
          ok: true,
          service: "MAX",
          mode: "unified-local-runtime",
          version: config.max?.version ?? "2.0.0",
        });
      }

      if (request.method === "GET" && ["/v1/modules"].includes(url.pathname)) {
        if (!authorized(request, apiToken)) {
          return sendJson(response, 401, { error: "Unauthorized." });
        }
        return sendJson(response, 200, {
          modules: [{
            name: "max",
            enabled: true,
            sourcePresent: true,
            manifestPresent: true,
            dependencyReady: true,
            root: ".",
            mode: "universal-agent"
          }]
        });
      }

      if (request.method === "GET" && url.pathname === "/v1/agents") {
        if (!authorized(request, apiToken)) return sendJson(response, 401, { error: "Unauthorized." });
        return sendJson(response, 200, { agents: listAgentRoles() });
      }

      if (request.method === "GET" && url.pathname === "/v1/tools") {
        if (!authorized(request, apiToken)) return sendJson(response, 401, { error: "Unauthorized." });
        return sendJson(response, 200, { tools: toolRegistry.list() });
      }

      const toolMatch = url.pathname.match(/^\/v1\/tools\/([^/]+)$/);
      if (request.method === "POST" && toolMatch) {
        if (!authorized(request, apiToken)) return sendJson(response, 401, { error: "Unauthorized." });
        const body = await readJsonBody(request);
        try {
          const result = await toolRegistry.invoke(decodeURIComponent(toolMatch[1]), body.input ?? {}, {
            taskId: body.taskId,
            target: body.target,
            approvalId: body.approvalId
          });
          return sendJson(response, 200, result);
        } catch (error) {
          if (error.approvalRequired) return sendJson(response, 202, { status: "approval_required", error: error.message });
          if (error.code === "TOOL_CAPACITY") return sendJson(response, 429, { error: error.message });
          return sendJson(response, 400, { error: error.message });
        }
      }

      if (request.method === "GET" && url.pathname === "/v1/capabilities") {
        if (!authorized(request, apiToken)) {
          return sendJson(response, 401, { error: "Unauthorized." });
        }
        return sendJson(response, 200, {
          capabilities: await inspectCapabilities(),
          owners: ["max"]
        });
      }

      if (request.method === "GET" && url.pathname === "/v1/tasks/recoverable") {
        if (!authorized(request, apiToken)) {
          return sendJson(response, 401, { error: "Unauthorized." });
        }
        return sendJson(response, 200, { tasks: await ledger.recoverable() });
      }

      if (request.method === "GET" && url.pathname === "/v1/tasks") {
        if (!authorized(request, apiToken)) {
          return sendJson(response, 401, { error: "Unauthorized." });
        }
        return sendJson(response, 200, {
          tasks: await ledger.list({
            status: url.searchParams.get("status") ?? undefined,
            limit: Number(url.searchParams.get("limit") ?? 100)
          })
        });
      }

      if (request.method === "POST" && url.pathname === "/v1/plans") {
        if (!authorized(request, apiToken)) {
          return sendJson(response, 401, { error: "Unauthorized." });
        }
        const body = await readJsonBody(request);
        const plan = createPlan(body, { maxSteps: config.budgets?.maxPlanSteps ?? 16 });
        return sendJson(response, 201, { plan });
      }

      if (request.method === "POST" && url.pathname === "/v1/plans/execute") {
        if (!authorized(request, apiToken)) {
          return sendJson(response, 401, { error: "Unauthorized." });
        }
        const body = await readJsonBody(request);
        const plan = createPlan(body, { maxSteps: config.budgets?.maxPlanSteps ?? 16 });
        const result = await executePlan(plan, coordinator);
        await audit({
          event: "plan_executed",
          taskId: plan.planId,
          status: result.status,
          total: result.total,
          completed: result.completed,
          failed: result.failed
        });
        return sendJson(response, mapTaskStatus(result.status), result);
      }

      if (request.method === "GET" && url.pathname === "/v1/skills/proposals") {
        if (!authorized(request, apiToken)) {
          return sendJson(response, 401, { error: "Unauthorized." });
        }
        return sendJson(response, 200, {
          proposals: await skills.listProposals({
            status: url.searchParams.get("status") ?? undefined,
            limit: Number(url.searchParams.get("limit") ?? 100)
          })
        });
      }

      if (request.method === "POST" && url.pathname === "/v1/skills/proposals") {
        if (!authorized(request, apiToken)) {
          return sendJson(response, 401, { error: "Unauthorized." });
        }
        const body = await readJsonBody(request);
        const proposal = await skills.propose(body);
        await audit({ event: "skill_proposed", taskId: proposal.id, status: "proposed" });
        return sendJson(response, 201, { proposal });
      }

      if (request.method === "POST" && url.pathname === "/v1/skills/promote") {
        if (!authorized(request, ownerToken)) {
          return sendJson(response, 401, { error: "Owner authorization required." });
        }
        const body = await readJsonBody(request);
        const proposal = await skills.promote({
          proposalId: body.proposalId,
          validation: body.validation,
          ownerAuthorized: true
        });
        await audit({ event: "skill_promoted", taskId: proposal.id, status: proposal.status });
        return sendJson(response, 200, { proposal });
      }

      if (request.method === "POST" && url.pathname === "/v1/skills/rollback") {
        if (!authorized(request, ownerToken)) {
          return sendJson(response, 401, { error: "Owner authorization required." });
        }
        const body = await readJsonBody(request);
        const result = await skills.rollback({
          name: body.name,
          version: body.version,
          ownerAuthorized: true
        });
        await audit({ event: "skill_rollback", status: "completed" });
        return sendJson(response, 200, result);
      }

      if (request.method === "GET" && url.pathname.startsWith("/v1/skills/active/")) {
        if (!authorized(request, apiToken)) {
          return sendJson(response, 401, { error: "Unauthorized." });
        }
        const name = decodeURIComponent(url.pathname.slice("/v1/skills/active/".length));
        return sendJson(response, 200, await skills.readActive(name));
      }

      if (request.method === "GET" && url.pathname === "/v1/memory/recall") {
        if (!authorized(request, apiToken)) return sendJson(response, 401, { error: "Unauthorized." });
        const records = await advancedMemory.recall({
          query: url.searchParams.get("query") ?? "",
          scope: url.searchParams.get("scope") ?? undefined,
          project: url.searchParams.get("project") ?? undefined,
          sessionId: url.searchParams.get("sessionId") ?? undefined,
          shareWithModelsOnly: url.searchParams.get("shareWithModelsOnly") === "true",
          limit: Number(url.searchParams.get("limit") ?? 20)
        });
        return sendJson(response, 200, { records });
      }

      if (request.method === "POST" && url.pathname === "/v1/memory/context") {
        if (!authorized(request, apiToken)) return sendJson(response, 401, { error: "Unauthorized." });
        const body = await readJsonBody(request);
        return sendJson(response, 200, { context: await advancedMemory.buildContext(body) });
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
        const record = await advancedMemory.remember(body);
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
      const taskResumeMatch = url.pathname.match(/^\/v1\/tasks\/([^/]+)\/resume$/);
      if (request.method === "POST" && taskResumeMatch) {
        if (!authorized(request, ownerToken)) {
          return sendJson(response, 401, { error: "Owner authorization required." });
        }
        const taskId = decodeURIComponent(taskResumeMatch[1]);
        const body = await readJsonBody(request);
        const resumed = await ledger.resume(taskId, {
          approvalId: body.approvalId,
          ownerAuthorized: true
        });
        await ledger.transition(taskId, "running");
        try {
          const result = await orchestrator.execute({
            taskId: resumed.taskId,
            kind: resumed.kind,
            effect: resumed.effect,
            prompt: resumed.prompt,
            target: resumed.target,
            approvalId: resumed.approvalId,
            metadata: { executionMode: resumed.executionMode ?? "auto" }
          });
          const ledgerStatus = result.status === "completed"
            ? "completed"
            : result.status === "partial"
              ? "partial"
              : result.status === "approval_required"
                ? "approval_required"
                : "failed";
          await ledger.transition(taskId, ledgerStatus, {
            error: result.message ?? result.error ?? "",
            resultSummary: result.output ?? result.message ?? result.status
          });
          await audit({ event: "task_resumed", taskId, status: result.status });
          return sendJson(response, mapTaskStatus(result.status), result);
        } catch (error) {
          await ledger.transition(taskId, "failed", { error: error.message });
          throw error;
        }
      }

      const taskIdMatch = url.pathname.match(/^\/v1\/tasks\/([^/]+)$/);
      if (request.method === "GET" && taskIdMatch) {
        if (!authorized(request, apiToken)) {
          return sendJson(response, 401, { error: "Unauthorized." });
        }
        const task = await ledger.get(decodeURIComponent(taskIdMatch[1]));
        if (!task) return sendJson(response, 404, { error: "Task not found." });
        return sendJson(response, 200, { task });
      }

      if (request.method === "POST" && url.pathname === "/v1/tasks") {
        if (!authorized(request, apiToken)) {
          return sendJson(response, 401, { error: "Unauthorized." });
        }
        const body = await readJsonBody(request);
        const saved = await ledger.create(body);
        await ledger.transition(saved.taskId, "running");
        try {
          const result = await orchestrator.execute({ ...body, taskId: saved.taskId });
          const ledgerStatus = result.status === "completed"
            ? "completed"
            : result.status === "partial"
              ? "partial"
              : result.status === "approval_required"
                ? "approval_required"
                : "failed";
          await ledger.transition(saved.taskId, ledgerStatus, {
            error: result.message ?? result.error ?? "",
            resultSummary: result.output ?? result.message ?? result.status
          });
          return sendJson(response, mapTaskStatus(result.status), result);
        } catch (error) {
          await ledger.transition(saved.taskId, "failed", { error: error.message });
          throw error;
        }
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
  console.log("One MAX agent runtime is active. Selected capabilities are implemented once in the universal codebase.");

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
