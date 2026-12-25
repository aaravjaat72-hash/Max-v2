import { spawn, spawnSync } from "node:child_process";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const HOST = "127.0.0.1";
const PORT = 8787;
const BASE = "http://" + HOST + ":" + PORT;

function parseEnv(raw) {
  const result = {};
  for (const line of raw.split(/\r?\n/)) {
    const match = line.match(/^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*?)\s*$/);
    if (match) result[match[1]] = match[2].replace(/^["']|["']$/g, "");
  }
  return result;
}

async function request(pathname, token, options = {}) {
  const response = await fetch(BASE + pathname, {
    method: options.method ?? "GET",
    headers: {
      ...(token ? { authorization: "Bearer " + token } : {}),
      ...(options.body === undefined ? {} : { "content-type": "application/json" })
    },
    ...(options.body === undefined ? {} : { body: JSON.stringify(options.body) })
  });
  const text = await response.text();
  let body = {};
  try { body = text ? JSON.parse(text) : {}; }
  catch { throw new Error(pathname + " returned non-JSON: " + text.slice(0, 300)); }
  if (!response.ok) throw new Error(pathname + " returned HTTP " + response.status + ": " + (body.error ?? text));
  return { response, body };
}

function assert(condition, message) {
  if (!condition) throw new Error("MAX smoke check failed: " + message);
}

async function waitForHealth(child, getOutput) {
  const deadline = Date.now() + 15_000;
  while (Date.now() < deadline) {
    if (child.exitCode !== null) throw new Error("MAX server exited early: " + getOutput());
    try {
      const response = await fetch(BASE + "/health");
      if (response.ok) return;
    } catch {}
    await new Promise((resolve) => setTimeout(resolve, 150));
  }
  throw new Error("MAX server did not become healthy within 15 seconds: " + getOutput());
}

const setup = spawnSync(process.execPath, ["max.mjs", "setup"], {
  cwd: ROOT,
  encoding: "utf8",
  timeout: 10_000
});
if (setup.status !== 0) throw new Error("MAX setup failed: " + (setup.stderr || setup.stdout));

const env = parseEnv(await readFile(path.join(ROOT, ".env"), "utf8"));
assert(env.MAX_API_TOKEN?.length >= 32, "setup must generate a local API token.");
assert(env.MAX_OWNER_TOKEN?.length >= 32, "setup must generate an owner token.");

const child = spawn(process.execPath, ["max.mjs", "start"], {
  cwd: ROOT,
  env: { ...process.env, MAX_API_TOKEN: env.MAX_API_TOKEN, MAX_OWNER_TOKEN: env.MAX_OWNER_TOKEN },
  stdio: ["ignore", "pipe", "pipe"],
  windowsHide: true
});
let output = "";
child.stdout.on("data", (chunk) => { output += chunk.toString(); });
child.stderr.on("data", (chunk) => { output += chunk.toString(); });

try {
  await waitForHealth(child, () => output);
  const dashboard = await fetch(BASE + "/");
  assert(dashboard.ok, "dashboard must serve HTTP 200.");
  const html = await dashboard.text();
  assert(html.includes("MAX — Personal AI Operating System"), "dashboard HTML must load.");

  const health = await request("/health");
  assert(health.body.ok === true, "health endpoint must report ok.");

  const [modules, capabilities, agents, tools] = await Promise.all([
    request("/v1/modules", env.MAX_API_TOKEN),
    request("/v1/capabilities", env.MAX_API_TOKEN),
    request("/v1/agents", env.MAX_API_TOKEN),
    request("/v1/tools", env.MAX_API_TOKEN)
  ]);
  assert(modules.body.modules?.length === 2, "both incorporated source modules must be visible.");
  assert(capabilities.body.capabilities?.length >= 20, "capability inventory must be populated.");
  assert(capabilities.body.capabilities.every((item) => item.available === true), "all advertised source capability paths must exist.");
  assert(agents.body.agents?.length >= 8, "specialist agent roster must be available.");
  assert(tools.body.tools?.length >= 4, "MAX built-in tool registry must be available.");

  const toolResult = await request("/v1/tools/max.capabilities.list", env.MAX_API_TOKEN, {
    method: "POST", body: { input: {} }
  });
  assert(toolResult.body.result?.length >= 20, "registered capability tool must execute.");

  await request("/v1/memory", env.MAX_API_TOKEN, {
    method: "POST",
    body: {
      scope: "project",
      project: "MAX",
      source: "CI smoke test",
      content: "MAX scoped memory smoke test"
    }
  });
  const memory = await request("/v1/memory/recall?query=MAX%20scoped%20memory&scope=project", env.MAX_API_TOKEN);
  assert(memory.body.records?.length >= 1, "scoped memory write and recall must work.");

  const plan = await request("/v1/plans", env.MAX_API_TOKEN, {
    method: "POST",
    body: {
      title: "CI smoke plan",
      objective: "Validate the local planner API.",
      steps: [{ id: "check-api", kind: "general", effect: "read_only", prompt: "Smoke test only." }]
    }
  });
  assert(plan.body.plan?.batches?.length === 1, "planner API must return an execution plan.");

  console.log("MAX local API smoke checks passed: dashboard, modules, capabilities, agents, tools, memory and planner.");
} finally {
  if (child.exitCode === null) {
    child.kill("SIGTERM");
    await Promise.race([
      new Promise((resolve) => child.once("exit", resolve)),
      new Promise((resolve) => setTimeout(resolve, 5_000))
    ]);
    if (child.exitCode === null) child.kill("SIGKILL");
  }
}
