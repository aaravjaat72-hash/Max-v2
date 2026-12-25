#!/usr/bin/env node
import { randomBytes } from "node:crypto";
import { spawn, spawnSync } from "node:child_process";
import {
  copyFile,
  chmod,
  mkdir,
  readFile,
  writeFile,
} from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { ApprovalRegistry } from "./max-core/src/approval-registry.mjs";
import { createAuditLogger } from "./max-core/src/audit.mjs";
import { createIntegratedModuleMap, inspectNativeModules } from "./max-core/src/native-runtime.mjs";
import { createMemoryStore } from "./max-core/src/memory-store.mjs";
import { MaxOrchestrator } from "./max-core/src/orchestrator.mjs";
import { MaxAgentCoordinator } from "./max-core/src/agent-coordinator.mjs";
import { resolveModelRoute } from "./max-core/src/router.mjs";
import { inspectCapabilities } from "./max-core/src/capability-catalog.mjs";
import { createPlan, executePlan } from "./max-core/src/planner.mjs";
import { SkillsRegistry } from "./max-core/src/skills-registry.mjs";
import { TaskLedger } from "./max-core/src/task-ledger.mjs";
import { listAgentRoles } from "./max-core/src/agent-roster.mjs";

const ROOT = path.dirname(fileURLToPath(import.meta.url));
const CONFIG_DIR = path.join(ROOT, "config");
const CONFIG_PATH = path.join(CONFIG_DIR, "max.json");
const EXAMPLE_CONFIG = path.join(CONFIG_DIR, "max.example.json");
const KUNOMAX_ROOT = path.join(ROOT, "modules", "kunomax");
const AUROTRONE_ROOT = path.join(ROOT, "modules", "aurotrone");

function printHelp() {
  console.log(`MAX v2 — one unified AI operating system

Usage:
  node max.mjs setup
  node max.mjs doctor
  node max.mjs install
  node max.mjs chat --kind research --module hybrid "Research and compare this topic"
  node max.mjs start
  node max.mjs gateway
  node max.mjs capabilities
  node max.mjs agents
  node max.mjs plan --plan-json '{"title":"...","objective":"...","steps":[...]}'
  node max.mjs plan-run --plan-json '{"title":"...","objective":"...","steps":[...]}'
  node max.mjs parallel --tasks-json '{"tasks":[...]}'
  node max.mjs tasks list|recoverable
  node max.mjs memory remember|search|export|delete
  node max.mjs skills list|propose|promote|rollback
  node max.mjs aurotrone <native Aurotrone CLI arguments>
  node max.mjs kunomax <native Kunomax CLI arguments>

Commands:
  setup         Create private MAX configuration and owner/API tokens.
  doctor        Check runtimes, source modules and installed dependencies.
  install       Install both incorporated projects' dependencies locally.
  chat          Run MAX Hybrid or a selected incorporated native agent.
  start         Start the authenticated localhost API and dashboard.
  gateway       Start Aurotrone's local gateway through MAX.
  capabilities  Show the live capability inventory and source readiness.
  agents        List MAX specialist agent roles and allowed task effects.
  plan          Validate a dependency-aware plan without executing it.
  plan-run      Execute a validated plan with bounded specialist agents.
  parallel      Run bounded child tasks through both incorporated projects.
  tasks         List durable task history and recoverable work.
  memory        Remember, search, export or owner-delete scoped memory.
  skills        Propose, validate, promote and roll back versioned skills.
  aurotrone     Access the full incorporated Aurotrone CLI.
  kunomax       Access the full incorporated Kunomax CLI.

Chat options:
  --kind       general | reasoning | coding | research | vision | voice | automation
  --module     hybrid | auto | aurotrone | kunomax
  --provider   Provider id (optional when model uses provider/model format)
  --model      Model id or provider/model
  --cwd        Workspace directory
  --effect     read_only | reversible_local_write | external_message | phone_call
  --prompt     Prompt text (or pass prompt as trailing arguments)

Examples:
  node max.mjs setup
  node max.mjs doctor
  node max.mjs chat --kind research --module hybrid "Research this topic"\n  node max.mjs chat --kind coding --module aurotrone --model provider/model "Inspect code"
  node max.mjs agents
  node max.mjs capabilities
  node max.mjs aurotrone --help
  node max.mjs kunomax --help

MAX keeps provider credentials in the relevant native module configuration or environment.
It does not invent, copy or expose credentials. External effects remain approval-gated.`);
}

async function loadRootEnv() {
  let raw;
  try {
    raw = await readFile(path.join(ROOT, ".env"), "utf8");
  } catch {
    return;
  }
  for (const line of raw.split(/\r?\n/)) {
    const match = line.match(/^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*?)\s*$/);
    if (!match || process.env[match[1]]) continue;
    let value = match[2];
    if ((value.startsWith('"') && value.endsWith('"')) || (value.startsWith("'") && value.endsWith("'"))) {
      value = value.slice(1, -1);
    }
    process.env[match[1]] = value;
  }
}

async function loadConfig() {
  const source = await readFile(
    (await fileExists(CONFIG_PATH)) ? CONFIG_PATH : EXAMPLE_CONFIG,
    "utf8",
  );
  return JSON.parse(source);
}

async function fileExists(target) {
  try {
    await readFile(target);
    return true;
  } catch {
    return false;
  }
}

async function setup() {
  await mkdir(CONFIG_DIR, { recursive: true });
  await mkdir(path.join(ROOT, ".max-data"), { recursive: true, mode: 0o700 });
  let configCreated = false;
  try {
    await copyFile(EXAMPLE_CONFIG, CONFIG_PATH, 1);
    configCreated = true;
  } catch (error) {
    if (error.code !== "EEXIST") throw error;
  }

  const envPath = path.join(ROOT, ".env");
  let envCreated = false;
  try {
    const apiToken = randomBytes(32).toString("base64url");
    const ownerToken = randomBytes(32).toString("base64url");
    const envText = [
      "# Local MAX secrets. This file is ignored by Git.",
      `MAX_API_TOKEN=${apiToken}`,
      `MAX_OWNER_TOKEN=${ownerToken}`,
      "MAX_AUDIT_PATH=.max-data/audit.jsonl",
      "",
    ].join("\n");
    await writeFile(envPath, envText, { flag: "wx", mode: 0o600 });
    try { await chmod(envPath, 0o600); } catch {}
    envCreated = true;
  } catch (error) {
    if (error.code !== "EEXIST") throw error;
  }

  console.log(configCreated ? "Created config/max.json from the example." : "Kept existing config/max.json.");
  console.log(envCreated ? "Created private .env tokens for the local MAX API." : "Kept existing .env file.");
  console.log("MAX local setup files are ready. Run: node max.mjs doctor");
}

function commandAvailable(command, args = ["--version"]) {
  const result = spawnSync(command, args, {
    stdio: "ignore",
    windowsHide: true,
    timeout: 5_000,
  });
  return !result.error && result.status === 0;
}

function versionTuple(value) {
  const match = String(value).match(/v?(\d+)\.(\d+)\.(\d+)/);
  return match ? match.slice(1).map(Number) : null;
}

function atLeast(actual, minimum) {
  for (let i = 0; i < minimum.length; i += 1) {
    if (actual[i] > minimum[i]) return true;
    if (actual[i] < minimum[i]) return false;
  }
  return true;
}

async function doctor() {
  await loadRootEnv();
  const config = await loadConfig();
  const modules = await inspectNativeModules(config);
  const checks = [];
  const node = versionTuple(process.versions.node);
  checks.push({
    name: "Node.js >= 26.1.0",
    ok: Boolean(node && atLeast(node, [26, 1, 0])),
    detail: process.versions.node,
  });
  checks.push({
    name: "pnpm",
    ok: commandAvailable("pnpm", ["--version"]),
    detail: "Required for Aurotrone and the Kunomax Node workspace.",
  });
  checks.push({
    name: "uv",
    ok: commandAvailable(config.modules?.kunomax?.uvCommand ?? "uv", ["--version"]),
    detail: "Required by the recommended Kunomax Python setup.",
  });

  for (const module of modules) {
    checks.push({
      name: `${module.name} source and manifest`,
      ok: module.sourcePresent && module.manifestPresent,
      detail: module.root,
    });
    checks.push({
      name: `${module.name} dependencies installed`,
      ok: module.dependencyReady,
      detail: module.dependencyReady ? "Dependency directory found." : "Run node max.mjs install.",
    });
  }

  const pythonCommand = config.modules?.kunomax?.pythonCommand ?? "python";
  const usesUv = config.modules?.kunomax?.useUv !== false;
  const pythonOkay = usesUv
    ? commandAvailable(config.modules?.kunomax?.uvCommand ?? "uv", ["--version"])
    : commandAvailable(pythonCommand, ["--version"]);
  checks.push({
    name: usesUv ? "Kunomax Python manager (uv)" : "Python interpreter",
    ok: pythonOkay,
    detail: pythonOkay
      ? (usesUv ? "uv is available; project targets Python 3.14." : `Available via ${pythonCommand}.`)
      : (usesUv ? "Install uv; it will resolve the project Python 3.14 from .python-version." : `Configure Python 3.14; command checked: ${pythonCommand}.`),
  });

  const routes = Object.values(config.modelRouting?.routes ?? {}).flat();
  checks.push({
    name: "Model route configured",
    ok: routes.some((route) => route && route.module && route.provider && route.model),
    detail: "Add at least one provider/model route in config/max.json.",
    warning: true,
  });
  checks.push({
    name: "MAX API tokens",
    ok: Boolean(process.env.MAX_API_TOKEN && process.env.MAX_OWNER_TOKEN),
    detail: "Run node max.mjs setup if the local API tokens are missing.",
    warning: true,
  });

  console.log("MAX v2 doctor\n");
  for (const check of checks) {
    const status = check.ok ? "OK" : check.warning ? "WARN" : "MISSING";
    console.log(`[${status}] ${check.name} — ${check.detail}`);
  }
  const blockers = checks.filter((check) => !check.ok && !check.warning);
  const warnings = checks.filter((check) => !check.ok && check.warning);
  console.log(`\n${checks.length - blockers.length - warnings.length} checks passed; ${blockers.length} blockers; ${warnings.length} warnings.`);
  if (blockers.length) process.exitCode = 1;
}

function runInteractive(command, args, cwd) {
  return new Promise((resolve) => {
    const child = spawn(command, args, {
      cwd,
      env: process.env,
      stdio: "inherit",
      shell: false,
      windowsHide: false,
    });
    child.once("error", (error) => {
      console.error(`Could not start ${command}: ${error.message}`);
      resolve(1);
    });
    child.once("close", (code) => resolve(code ?? 1));
  });
}

async function install() {
  const steps = [
    { name: "Aurotrone Node dependencies", command: "pnpm", args: ["install", "--frozen-lockfile"], cwd: AUROTRONE_ROOT },
    { name: "Kunomax Node workspace dependencies", command: "pnpm", args: ["install", "--frozen-lockfile"], cwd: KUNOMAX_ROOT },
    { name: "Kunomax Python dependencies", command: "uv", args: ["sync", "--frozen"], cwd: KUNOMAX_ROOT },
  ];
  for (const step of steps) {
    console.log(`\n==> ${step.name}`);
    const code = await runInteractive(step.command, step.args, step.cwd);
    if (code !== 0) {
      process.exitCode = code;
      console.error(`Stopped after failure in: ${step.name}`);
      return;
    }
  }
  console.log("\nBoth incorporated modules have completed their dependency installation commands.");
}

function parseChatArgs(args) {
  const options = { kind: "general", effect: "read_only" };
  const prompt = [];
  for (let index = 0; index < args.length; index += 1) {
    const item = args[index];
    if (item === "--prompt" || item === "--kind" || item === "--module" ||
        item === "--provider" || item === "--model" || item === "--cwd" || item === "--effect") {
      const key = item.slice(2);
      const value = args[index + 1];
      if (!value || value.startsWith("--")) throw new Error(`Missing value for ${item}.`);
      options[key] = value;
      index += 1;
    } else if (item.startsWith("--")) {
      throw new Error(`Unknown chat option: ${item}.`);
    } else {
      prompt.push(item);
    }
  }
  if (prompt.length && !options.prompt) options.prompt = prompt.join(" ");
  options.prompt = String(options.prompt ?? "").trim();
  if (!options.prompt) throw new Error("Provide a prompt using --prompt or trailing text.");
  return options;
}

function routeForChat(config, options) {
  const configured = Array.isArray(config.modelRouting?.routes?.[options.kind])
    ? config.modelRouting.routes[options.kind]
    : [];
  if (options.module === "hybrid") {
    const hybrid = configured.find((item) => item?.module === "hybrid");
    if (!hybrid) {
      throw new Error("No MAX Hybrid route is configured for " + options.kind + ". Add both native engine routes and a synthesis route in config/max.json.");
    }
    return hybrid;
  }

  const preferredModule = options.module === "auto" ? undefined : options.module;
  const existing = (!preferredModule
    ? configured.find((item) => item?.module === "hybrid") ?? configured.find((item) => item?.module !== "hybrid")
    : configured.find((item) => item?.module === preferredModule)) ?? resolveModelRoute(options.kind, config.modelRouting);
  if (!preferredModule && existing?.module === "hybrid") return existing;
  const model = options.model ?? existing?.model;
  const module = preferredModule ?? existing?.module ?? "aurotrone";
  if (!model) {
    throw new Error("No model supplied and no model route is configured. Add a route in config/max.json or pass --model provider/model.");
  }

  let provider = options.provider ?? existing?.provider;
  if (!provider && model.includes("/")) provider = model.split("/")[0];
  if (!provider) throw new Error("Provider is required. Use --provider or provider/model format.");
  return { module, provider, model, baseUrl: existing?.baseUrl };
}

async function chat(args) {
  await loadRootEnv();
  const options = parseChatArgs(args);
  const config = await loadConfig();
  const route = routeForChat(config, options);
  config.runtime ??= {};
  if (options.cwd) config.runtime.workspaceRoot = path.resolve(options.cwd);
  config.modelRouting ??= {};
  config.modelRouting.routes ??= {};
  const current = Array.isArray(config.modelRouting.routes[options.kind])
    ? config.modelRouting.routes[options.kind]
    : [];
  config.modelRouting.routes[options.kind] = [
    route,
    ...current.filter((item) => item?.module !== route.module || item?.model !== route.model),
  ];

  const auditPath = process.env.MAX_AUDIT_PATH
    ? path.resolve(ROOT, process.env.MAX_AUDIT_PATH)
    : path.join(ROOT, ".max-data", "audit.jsonl");
  const memory = createMemoryStore({
    filePath: path.join(ROOT, ".max-data", "memory.jsonl"),
    allowSensitiveFacts: config.memory?.allowSensitiveFacts === true,
    retentionDays: config.memory?.retentionDays ?? 365,
  });
  const orchestrator = new MaxOrchestrator({
    config,
    modules: createIntegratedModuleMap(config),
    approvals: new ApprovalRegistry(),
    audit: createAuditLogger(auditPath),
    memory,
  });
  const result = await orchestrator.execute({
    kind: options.kind,
    effect: options.effect,
    prompt: options.prompt,
    metadata: { executionMode: options.module ?? "auto" },
  });

  console.log(JSON.stringify(result, null, 2));
  if (result.status !== "completed") process.exitCode = 1;
}

async function memoryCommand(args) {
  await loadRootEnv();
  const config = await loadConfig();
  const [action, ...rest] = args;
  const options = {};
  const positional = [];
  for (let index = 0; index < rest.length; index += 1) {
    const item = rest[index];
    if (item === "--share-with-models") {
      options.shareWithModels = true;
      continue;
    }
    if (["--type", "--source", "--project", "--sensitivity", "--text", "--query", "--id", "--limit", "--tags"].includes(item)) {
      const value = rest[index + 1];
      if (!value || value.startsWith("--")) throw new Error("Missing value for " + item + ".");
      options[item.slice(2)] = value;
      index += 1;
    } else if (item.startsWith("--")) {
      throw new Error("Unknown memory option: " + item + ".");
    } else {
      positional.push(item);
    }
  }

  const memory = createMemoryStore({
    filePath: path.join(ROOT, ".max-data", "memory.jsonl"),
    allowSensitiveFacts: config.memory?.allowSensitiveFacts === true,
    retentionDays: config.memory?.retentionDays ?? 365,
  });
  const audit = createAuditLogger(path.join(ROOT, ".max-data", "audit.jsonl"));

  if (action === "remember") {
    const record = await memory.remember({
      type: options.type ?? "note",
      content: options.text ?? positional.join(" "),
      source: options.source ?? "owner_cli",
      project: options.project ?? "",
      sensitivity: options.sensitivity ?? "normal",
      shareWithModels: options.shareWithModels === true,
      tags: options.tags ? options.tags.split(",").map((tag) => tag.trim()).filter(Boolean) : [],
    });
    await audit({ event: "memory_recorded", status: "stored" });
    console.log(JSON.stringify(record, null, 2));
    return;
  }
  if (action === "search") {
    const records = await memory.search({
      query: options.query ?? positional.join(" "),
      type: options.type,
      project: options.project,
      limit: options.limit,
    });
    console.log(JSON.stringify(records, null, 2));
    return;
  }
  if (action === "export") {
    const records = await memory.exportAll();
    console.log(JSON.stringify(records, null, 2));
    return;
  }
  if (action === "delete") {
    const id = options.id ?? positional[0];
    const deleted = await memory.delete(id, { ownerAuthorized: true });
    if (deleted) await audit({ event: "memory_deleted", status: "deleted" });
    console.log(JSON.stringify({ deleted, id }));
    return;
  }
  throw new Error("Usage: node max.mjs memory remember|search|export|delete ...");
}

async function parallelCommand(args) {
  await loadRootEnv();
  const config = await loadConfig();
  const jsonIndex = args.indexOf('--tasks-json');
  if (jsonIndex < 0 || !args[jsonIndex + 1]) {
    throw new Error('Usage: node max.mjs parallel --tasks-json \'{"tasks":[...]}\'');
  }
  let input;
  try { input = JSON.parse(args[jsonIndex + 1]); }
  catch { throw new Error('--tasks-json must contain valid JSON.'); }
  const auditPath = process.env.MAX_AUDIT_PATH
    ? path.resolve(ROOT, process.env.MAX_AUDIT_PATH)
    : path.join(ROOT, '.max-data', 'audit.jsonl');
  const memory = createMemoryStore({
    filePath: path.join(ROOT, ".max-data", "memory.jsonl"),
    allowSensitiveFacts: config.memory?.allowSensitiveFacts === true,
    retentionDays: config.memory?.retentionDays ?? 365,
  });
  const orchestrator = new MaxOrchestrator({
    config,
    modules: createIntegratedModuleMap(config),
    approvals: new ApprovalRegistry(),
    audit: createAuditLogger(auditPath),
    memory,
  });
  const coordinator = new MaxAgentCoordinator({
    orchestrator,
    maxChildAgents: config.budgets?.maxChildAgents ?? 4,
    maxConcurrentTasks: config.runtime?.maxConcurrentTasks ?? 3,
  });
  const result = await coordinator.executeParallel(input);
  console.log(JSON.stringify(result, null, 2));
  if (result.status !== 'completed') process.exitCode = 1;
}
function parseJsonFlag(args, flag) {
  const index = args.indexOf(flag);
  if (index < 0 || !args[index + 1]) throw new Error("Missing " + flag + " JSON value.");
  try { return JSON.parse(args[index + 1]); }
  catch { throw new Error(flag + " must contain valid JSON."); }
}

async function capabilitiesCommand(args) {
  const ownerIndex = args.indexOf("--owner");
  const owner = ownerIndex >= 0 ? args[ownerIndex + 1] : undefined;
  console.log(JSON.stringify(await inspectCapabilities({ owner }), null, 2));
}

async function planCommand(args, shouldExecute = false) {
  const input = parseJsonFlag(args, "--plan-json");
  const config = await loadConfig();
  const plan = createPlan(input, { maxSteps: config.budgets?.maxPlanSteps ?? 16 });
  if (!shouldExecute) {
    console.log(JSON.stringify({ plan }, null, 2));
    return;
  }
  const memory = createMemoryStore({
    filePath: path.join(ROOT, ".max-data", "memory.jsonl"),
    allowSensitiveFacts: config.memory?.allowSensitiveFacts === true,
    retentionDays: config.memory?.retentionDays ?? 365,
  });
  const orchestrator = new MaxOrchestrator({
    config,
    modules: createIntegratedModuleMap(config),
    approvals: new ApprovalRegistry(),
    audit: createAuditLogger(path.join(ROOT, ".max-data", "audit.jsonl")),
    memory,
  });
  const coordinator = new MaxAgentCoordinator({
    orchestrator,
    maxChildAgents: config.budgets?.maxChildAgents ?? 4,
    maxConcurrentTasks: config.runtime?.maxConcurrentTasks ?? 3,
  });
  const result = await executePlan(plan, coordinator);
  console.log(JSON.stringify(result, null, 2));
  if (result.status !== "completed") process.exitCode = 1;
}

async function tasksCommand(args) {
  const ledger = new TaskLedger({
    filePath: path.join(ROOT, ".max-data", "task-ledger.jsonl")
  });
  const action = args[0] ?? "list";
  const records = action === "recoverable"
    ? await ledger.recoverable()
    : action === "list"
      ? await ledger.list({ status: args.includes("--status") ? args[args.indexOf("--status") + 1] : undefined })
      : null;
  if (!records) throw new Error("Usage: node max.mjs tasks list|recoverable [--status <status>]");
  console.log(JSON.stringify({ tasks: records }, null, 2));
}

async function skillsCommand(args) {
  const config = await loadConfig();
  const registry = new SkillsRegistry({
    rootPath: path.join(ROOT, ".max-data", "skills-registry"),
    config
  });
  const [action, ...rest] = args;
  const getValue = (flag) => {
    const index = rest.indexOf(flag);
    return index >= 0 ? rest[index + 1] : undefined;
  };

  if (action === "list") {
    console.log(JSON.stringify({ proposals: await registry.listProposals() }, null, 2));
    return;
  }
  if (action === "propose") {
    const name = getValue("--name");
    const file = getValue("--content-file");
    if (!name || !file) throw new Error("Usage: node max.mjs skills propose --name <slug> --content-file <path> [--risk low|medium|high|security|core]");
    const content = await readFile(path.resolve(file), "utf8");
    const proposal = await registry.propose({ name, content, risk: getValue("--risk") ?? "high", source: "owner_cli" });
    console.log(JSON.stringify({ proposal }, null, 2));
    return;
  }
  if (action === "promote") {
    const proposalId = getValue("--id");
    const checks = parseJsonFlag(rest, "--checks-json");
    if (!proposalId) throw new Error("Usage: node max.mjs skills promote --id <proposal-id> --checks-json <JSON>");
    const proposal = await registry.promote({ proposalId, validation: checks, ownerAuthorized: true });
    console.log(JSON.stringify({ proposal }, null, 2));
    return;
  }
  if (action === "rollback") {
    const name = getValue("--name");
    const version = getValue("--version");
    if (!name || !version) throw new Error("Usage: node max.mjs skills rollback --name <slug> --version v001");
    console.log(JSON.stringify(await registry.rollback({ name, version, ownerAuthorized: true }), null, 2));
    return;
  }
  throw new Error("Usage: node max.mjs skills list|propose|promote|rollback ...");
}

async function passthroughAurotrone(args) {
  return runInteractive(
    process.execPath,
    [path.join(AUROTRONE_ROOT, "aurotrone.mjs"), ...args],
    process.cwd(),
  );
}

async function passthroughKunomax(args) {
  const config = await loadConfig();
  const uv = config.modules?.kunomax?.uvCommand ?? "uv";
  return runInteractive(
    uv,
    ["run", "--project", KUNOMAX_ROOT, "--frozen", "kunomax", ...args],
    process.cwd(),
  );
}

async function startGateway() {
  return passthroughAurotrone(["gateway", "run"]);
}

async function main() {
  const [command, ...args] = process.argv.slice(2);
  if (!command || command === "help" || command === "--help" || command === "-h") {
    printHelp();
    return;
  }
  if (command === "setup") return setup();
  if (command === "doctor") return doctor();
  if (command === "install") return install();
  if (command === "chat" || command === "run") return chat(args);
  if (command === "start" || command === "server") {
    await loadRootEnv();
    await import("./max-core/src/server.mjs");
    return;
  }
  if (command === "memory") return memoryCommand(args);
  if (command === "parallel") return parallelCommand(args);
  if (command === "capabilities") return capabilitiesCommand(args);
  if (command === "agents") {
    console.log(JSON.stringify({ agents: listAgentRoles() }, null, 2));
    return;
  }
  if (command === "plan") return planCommand(args, false);
  if (command === "plan-run") return planCommand(args, true);
  if (command === "tasks") return tasksCommand(args);
  if (command === "skills") return skillsCommand(args);
  if (command === "gateway") {
    await loadRootEnv();
    const code = await startGateway();
    if (code !== 0) process.exitCode = code;
    return;
  }
  if (command === "aurotrone") {
    const code = await passthroughAurotrone(args);
    if (code !== 0) process.exitCode = code;
    return;
  }
  if (command === "kunomax") {
    const code = await passthroughKunomax(args);
    if (code !== 0) process.exitCode = code;
    return;
  }
  throw new Error(`Unknown command: ${command}`);
}

main().catch((error) => {
  console.error(`MAX: ${error.message}`);
  process.exitCode = 1;
});
