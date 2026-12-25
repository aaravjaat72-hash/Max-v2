import { spawn } from "node:child_process";
import { access } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const MODULE_ROOTS = Object.freeze({
  aurotrone: path.join(ROOT, "modules", "aurotrone"),
  kunomax: path.join(ROOT, "modules", "kunomax"),
});
const MAX_OUTPUT_BYTES = 2 * 1024 * 1024;

function redact(value) {
  return String(value ?? "")
    .replace(/(Bearer\s+)[A-Za-z0-9._~-]+/gi, "$1[REDACTED]")
    .replace(/\b(sk-[A-Za-z0-9_-]{12,})\b/g, "[REDACTED_API_KEY]")
    .replace(/\b(AC[a-f0-9]{20,})\b/gi, "[REDACTED_ACCOUNT_TOKEN]");
}

function modelId(route) {
  const model = String(route?.model ?? "").trim();
  if (!model) throw new Error("No model is configured for this route.");
  if (model.includes("/")) return model;
  const provider = String(route?.provider ?? "").trim();
  return provider ? `${provider}/${model}` : model;
}

export function buildNativeCommand({ engine, module: moduleName, task, route, config = {} }) {\n  const selectedModule = moduleName ?? engine;
  const prompt = String(task?.prompt ?? "").trim();
  if (!prompt) throw new TypeError("Task prompt is required.");
  const model = modelId(route);
  const runtime = config.runtime ?? {};
  const workspace = path.resolve(ROOT, runtime.workspaceRoot ?? ".");

  if (selectedModule === "aurotrone") {
    const moduleRoot = MODULE_ROOTS.aurotrone;
    return {
      command: config.modules?.aurotrone?.nodeCommand ?? process.execPath,
      args: [
        path.join(moduleRoot, "aurotrone.mjs"),
        "agent",
        "exec",
        prompt,
        "--cwd",
        workspace,
        "--model",
        model,
        "--json",
      ],
      cwd: workspace,
      moduleRoot,
      timeoutMs: runtime.taskTimeoutMs ?? 900_000,
    };
  }

  if (selectedModule === "kunomax") {
    const moduleRoot = MODULE_ROOTS.kunomax;
    const moduleConfig = config.modules?.kunomax ?? {};
    const maxTurns = Math.max(1, Math.min(200, Number(moduleConfig.maxTurns ?? 20)));
    const pythonArgs = [
      path.join(moduleRoot, "run_agent.py"),
      "--query",
      prompt,
      "--model",
      model,
      "--max-turns",
      String(maxTurns),
    ];
    if (typeof route.baseUrl === "string" && route.baseUrl.trim()) {
      pythonArgs.push("--base-url", route.baseUrl.trim());
    }

    if (moduleConfig.useUv !== false) {
      return {
        command: moduleConfig.uvCommand ?? "uv",
        args: [
          "run",
          "--project",
          moduleRoot,
          "--frozen",
          "python",
          ...pythonArgs,
        ],
        cwd: workspace,
        moduleRoot,
        timeoutMs: runtime.taskTimeoutMs ?? 900_000,
      };
    }

    return {
      command: moduleConfig.pythonCommand ?? "python",
      args: pythonArgs,
      cwd: workspace,
      moduleRoot,
      timeoutMs: runtime.taskTimeoutMs ?? 900_000,
    };
  }

  throw new TypeError(`Unknown MAX module: ${selectedModule}`);
}

export function isRetryableModuleFailure(detail) {
  return /\b429\b|rate.?limit|temporar|timeout|timed out|econnreset|econnrefused|enotfound|network|\b5\d\d\b/i.test(String(detail ?? ""));
}

function runProcess(spec, { timeoutMs, env = process.env } = {}) {
  return new Promise((resolve, reject) => {
    const child = spawn(spec.command, spec.args, {
      cwd: spec.cwd,
      env,
      shell: false,
      windowsHide: true,
      stdio: ["ignore", "pipe", "pipe"],
    });

    const stdout = [];
    const stderr = [];
    let outputBytes = 0;
    let settled = false;
    let timedOut = false;
    let timer;
    let forceKillTimer;
    const timeout = Math.max(1_000, Math.min(3_600_000, timeoutMs ?? spec.timeoutMs ?? 900_000));

    const finish = (error, result) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      clearTimeout(forceKillTimer);
      if (error) reject(error);
      else resolve(result);
    };

    const collect = (target, chunk) => {
      outputBytes += chunk.length;
      if (outputBytes > MAX_OUTPUT_BYTES) {
        child.kill("SIGTERM");
        finish(new Error("MAX module output exceeded the 2 MiB safety limit."));
        return;
      }
      target.push(chunk);
    };

    child.stdout.on("data", (chunk) => collect(stdout, chunk));
    child.stderr.on("data", (chunk) => collect(stderr, chunk));
    child.once("error", (error) => {
      const reason = error.code === "ENOENT"
        ? `Required command not found: ${spec.command}. Run MAX setup/doctor and install the module dependencies.`
        : `Could not start ${spec.command}: ${error.message}`;
      finish(new Error(redact(reason)));
    });
    child.once("close", (code, signal) => {
      const out = Buffer.concat(stdout).toString("utf8").trim();
      const err = redact(Buffer.concat(stderr).toString("utf8").trim());
      if (timedOut) {
        const error = new Error("MAX module timed out after " + Math.round(timeout / 1000) + " seconds.");
        error.retryable = true;
        finish(error);
        return;
      }
      if (code !== 0) {
        const detail = err || out || `Process exited with code ${code ?? signal ?? "unknown"}.`;
        const error = new Error(redact(detail.slice(-4_000)));
        error.retryable = isRetryableModuleFailure(detail);
        finish(error);
        return;
      }
      finish(null, { output: out, stderr: err, exitCode: code });
    });

    timer = setTimeout(() => {
      timedOut = true;
      child.kill("SIGTERM");
      forceKillTimer = setTimeout(() => child.kill("SIGKILL"), 5_000);
      forceKillTimer.unref();
    }, timeout);
    timer.unref();
  });
}

function parseStructuredOutput(text) {
  if (!text) return null;
  const candidates = [text];
  const lines = text.split(/\r?\n/);
  for (let i = lines.length - 1; i >= 0; i -= 1) {
    if (lines[i].trim().startsWith("{")) candidates.push(lines[i].trim());
  }
  for (const candidate of candidates) {
    try {
      const parsed = JSON.parse(candidate);
      if (parsed && typeof parsed === "object") return parsed;
    } catch {
      // Aurotrone can emit diagnostic lines around its final JSON envelope.
    }
  }
  return null;
}

export async function executeNativeModule({ engine, task, route, config, options = {} }) {
  const spec = buildNativeCommand({ engine, task, route, config });
  const result = await runProcess(spec, {
    timeoutMs: options.timeoutMs ?? spec.timeoutMs,
    env: {
      ...process.env,
      MAX_TASK_ID: String(task.taskId ?? ""),
      MAX_TASK_KIND: String(task.kind ?? "general"),
    },
  });
  const structured = parseStructuredOutput(result.output);
  const output = structured
    ? (structured.final ?? structured.output ?? structured.text ?? structured.result?.text ?? result.output)
    : result.output;

  return {
    engine,
    output,
    structured,
    exitCode: result.exitCode,
    stderr: result.stderr || undefined,
  };
}

async function pathExists(target) {
  try {
    await access(target);
    return true;
  } catch {
    return false;
  }
}

export async function inspectNativeModules(config = {}) {
  const result = [];
  for (const name of ["aurotrone", "kunomax"]) {
    const root = MODULE_ROOTS[name];
    const entrypoint = name === "aurotrone"
      ? path.join(root, "aurotrone.mjs")
      : path.join(root, "run_agent.py");
    const enabled = config.modules?.[name]?.enabled !== false;
    const sourcePresent = await pathExists(entrypoint);
    const manifestPresent = await pathExists(
      path.join(root, name === "aurotrone" ? "package.json" : "pyproject.toml"),
    );
    let dependencyReady = false;
    if (name === "aurotrone") {
      dependencyReady = await pathExists(path.join(root, "node_modules"));
    } else {
      dependencyReady = await pathExists(path.join(root, ".venv"));
    }
    result.push({
      name,
      enabled,
      sourcePresent,
      manifestPresent,
      dependencyReady,
      root: path.relative(ROOT, root),
      mode: "local",
    });
  }
  return result;
}

export function createIntegratedModuleMap(config) {
  const engines = new Map();
  for (const name of ["aurotrone", "kunomax"]) {
    if (config.modules?.[name]?.enabled === false) continue;
    engines.set(name, {
      name,
      async health() {
        const [state] = (await inspectNativeModules({
          modules: { [name]: config.modules?.[name] ?? {} },
        })).filter((entry) => entry.name === name);
        return state;
      },
      execute(task, route, options = {}) {
        return executeNativeModule({ engine: name, task, route, config, options });
      },
    });
  }
  return engines;
}

// Backward-compatible export for early MAX v2 prototype callers.
export const createNativeEngineMap = createIntegratedModuleMap;
