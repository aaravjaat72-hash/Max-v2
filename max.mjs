#!/usr/bin/env node
import { randomBytes } from "node:crypto";
import { spawnSync } from "node:child_process";
import {
  copyFile,
  chmod,
  mkdir,
  readFile,
  writeFile,
} from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { resolveModelRoute } from "./max-core/src/providers/router.mjs";
import { inspectCapabilities } from "./max-core/src/capabilities/catalog.mjs";
import { createPlan, executePlan } from "./max-core/src/planning/planner.mjs";
import { listAgentRoles } from "./max-core/src/agent/roster.mjs";
import { createMaxRuntime } from "./max-core/src/runtime/factory.mjs";

const ROOT = path.dirname(fileURLToPath(import.meta.url));
const CONFIG_DIR = path.join(ROOT, "config");
const CONFIG_PATH = path.join(CONFIG_DIR, "max.json");
const EXAMPLE_CONFIG = path.join(CONFIG_DIR, "max.example.json");

function printHelp() {
  console.log(`MAX v2 — Universal AI Agent

Usage:
  node max.mjs setup
  node max.mjs doctor
  node max.mjs install
  node max.mjs chat --kind coding "Inspect and improve this project"
  node max.mjs chat --kind research --provider nvidia --model provider/model "Research this topic"
  node max.mjs start
  node max.mjs capabilities
  node max.mjs agents
  node max.mjs plan --plan-json '{"title":"...","objective":"...","steps":[...]}'
  node max.mjs plan-run --plan-json '{"title":"...","objective":"...","steps":[...]}'
  node max.mjs parallel --tasks-json '{"tasks":[...]}'
  node max.mjs tasks list|recoverable
  node max.mjs memory remember|search|export|delete
  node max.mjs skills list|propose|promote|rollback

Commands:
  setup         Create private MAX configuration and local API tokens.
  doctor        Check Node.js, config, data folders and model routes.
  install       Prepare the root MAX project.
  chat          Run a task through MAX's single tool-calling agent loop.
  start         Start MAX's authenticated localhost API and dashboard.
  capabilities  Show MAX's selected and native capabilities.
  agents        List MAX's internal specialist roles.
  plan          Validate a dependency-aware plan.
  plan-run      Execute a plan through MAX's internal specialist coordinator.
  parallel      Run bounded child tasks through the same MAX runtime.
  tasks         List durable task history and recoverable work.
  memory        Remember, search, export or owner-delete scoped memory.
  skills        Propose, validate, promote and roll back versioned skills.

Chat options:
  --kind        general | reasoning | coding | research | vision | voice | automation
  --provider    Provider id (openai, openrouter, nvidia, groq, deepseek, ollama, etc.)
  --model       Model id
  --base-url    Optional OpenAI-compatible API base URL
  --api-key-env Environment variable name holding the provider key
  --cwd         Workspace directory
  --effect      read_only | reversible_local_write | external_message | phone_call

Provider credentials are read from environment variables; MAX never invents or commits secrets.
A single MAX agent loop owns planning, tool dispatch, memory, approvals and task state.`);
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
      "MAX_TELEGRAM_BOT_TOKEN=",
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
  const checks = [];
  const node = versionTuple(process.versions.node);
  checks.push({
    name: "Node.js >= 26.1.0",
    ok: Boolean(node && atLeast(node, [26, 1, 0])),
    detail: process.versions.node
  });
  checks.push({
    name: "MAX example configuration",
    ok: Boolean(config.runtime && config.modelRouting && config.memory),
    detail: "Root config is readable."
  });
  checks.push({
    name: "Persistent data directory",
    ok: await canCreateDataDirectory(),
    detail: path.join(ROOT, ".max-data")
  });
  const routes = Object.values(config.modelRouting?.routes ?? {}).flat();
  const routeReady = routes.some((route) => route && route.provider && route.model) ||
    (config.modelRouting?.defaultProvider && config.modelRouting?.defaultModel);
  checks.push({
    name: "Provider/model route",
    ok: Boolean(routeReady),
    detail: "Configure at least one route in config/max.json.",
    warning: true
  });
  checks.push({
    name: "MAX API tokens",
    ok: Boolean(process.env.MAX_API_TOKEN && process.env.MAX_OWNER_TOKEN),
    detail: "Run node max.mjs setup if local API tokens are missing.",
    warning: true
  });
  for (const check of checks) {
    const status = check.ok ? "OK" : check.warning ? "WARN" : "MISSING";
    console.log("[" + status + "] " + check.name + " — " + check.detail);
  }
  const blockers = checks.filter((check) => !check.ok && !check.warning);
  const warnings = checks.filter((check) => !check.ok && check.warning);
  console.log("\n" + (checks.length - blockers.length - warnings.length) + " checks passed; " + blockers.length + " blockers; " + warnings.length + " warnings.");
  if (blockers.length) process.exitCode = 1;
}

async function canCreateDataDirectory() {
  try {
    await mkdir(path.join(ROOT, ".max-data"), { recursive: true, mode: 0o700 });
    return true;
  } catch { return false; }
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
  await mkdir(path.join(ROOT, ".max-data"), { recursive: true, mode: 0o700 });
  console.log("MAX uses one root project. There are no duplicated upstream runtimes to install.");
  console.log("Install the root package dependencies with: pnpm install");
}

function parseChatArgs(args) {
  const options = { kind: "general", effect: "read_only" };
  const prompt = [];
  const valueFlags = new Set(["--prompt", "--kind", "--provider", "--model", "--base-url", "--api-key-env", "--cwd", "--effect"]);
  for (let index = 0; index < args.length; index += 1) {
    const item = args[index];
    if (valueFlags.has(item)) {
      const value = args[index + 1];
      if (!value || value.startsWith("--")) throw new Error("Missing value for " + item + ".");
      const key = item.slice(2).replace(/-([a-z])/g, (_, letter) => letter.toUpperCase());
      options[key] = value;
      index += 1;
    } else if (item.startsWith("--")) {
      throw new Error("Unknown chat option: " + item + ".");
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
  const existing = resolveModelRoute(options.kind, config.modelRouting);
  const model = options.model ?? existing?.model;
  const provider = options.provider ?? existing?.provider ??
    (typeof model === "string" && model.includes("/") ? model.split("/")[0] : undefined);
  if (!provider || !model) {
    throw new Error("No provider/model route supplied. Configure modelRouting or pass --provider and --model.");
  }
  return {
    provider,
    model: model.includes("/") && model.split("/")[0].toLowerCase() === provider.toLowerCase() ? model.split("/").slice(1).join("/") : model,
    baseUrl: options.baseUrl ?? existing?.baseUrl,
    apiKeyEnv: options.apiKeyEnv ?? existing?.apiKeyEnv
  };
}

async function chat(args) {
  await loadRootEnv();
  const options = parseChatArgs(args);
  const config = await loadConfig();
  const route = routeForChat(config, options);
  if (options.cwd) config.runtime.workspaceRoot = path.resolve(options.cwd);
  config.modelRouting ??= {};
  config.modelRouting.routes ??= {};
  const existingRoutes = Array.isArray(config.modelRouting.routes[options.kind])
    ? config.modelRouting.routes[options.kind]
    : [];
  config.modelRouting.routes[options.kind] = [
    route,
    ...existingRoutes.filter((item) => item?.provider !== route.provider || item?.model !== route.model)
  ];
  const runtime = await createMaxRuntime({ root: ROOT, config });
  const result = await runtime.orchestrator.execute({
    kind: options.kind,
    effect: options.effect,
    prompt: options.prompt,
    target: ""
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

  const runtime = await createMaxRuntime({ root: ROOT, config });
  const memory = runtime.memory;
  const audit = runtime.audit;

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
  const input = parseJsonFlag(args, "--tasks-json");
  const runtime = await createMaxRuntime({ root: ROOT, config });
  const result = await runtime.coordinator.executeParallel(input);
  console.log(JSON.stringify(result, null, 2));
  if (result.status !== "completed") process.exitCode = 1;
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
  const runtime = await createMaxRuntime({ root: ROOT, config });
  const result = await executePlan(plan, runtime.coordinator);
  console.log(JSON.stringify(result, null, 2));
  if (result.status !== "completed") process.exitCode = 1;
}
async function tasksCommand(args) {
  const config = await loadConfig();
  const ledger = (await createMaxRuntime({ root: ROOT, config })).ledger;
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
  const registry = (await createMaxRuntime({ root: ROOT, config })).skills;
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
    await import("./max-core/src/api/server.mjs");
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
    throw new Error("Messaging gateway adapters are being consolidated into MAX; use the MAX API/dashboard for local tasks in this build.");
  }
  throw new Error(`Unknown command: ${command}`);
}

main().catch((error) => {
  console.error(`MAX: ${error.message}`);
  process.exitCode = 1;
});
