import { spawn } from "node:child_process";
import { stat } from "node:fs/promises";
import { createWorkspaceGuard } from "../workspace/security.mjs";

const MAX_OUTPUT_BYTES = 120_000;
const SAFE_ENV_KEYS = new Set([
  "PATH", "HOME", "USERPROFILE", "USER", "LOGNAME", "TMP", "TEMP", "TMPDIR",
  "SYSTEMROOT", "WINDIR", "PATHEXT", "COMSPEC", "APPDATA", "LOCALAPPDATA",
  "LANG", "LC_ALL", "TERM", "CI", "NO_COLOR", "PWD"
]);
const COMMANDS = new Set([
  "git", "node", "npm", "pnpm", "python", "python3", "uv", "pytest", "ruff",
  "ls", "pwd", "find", "grep", "rg", "cat", "head", "tail", "wc", "mkdir"
]);

function runProcess({ command, args, cwd, timeoutMs, signal }) {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) {
      reject(signal.reason ?? new Error("Command cancelled."));
      return;
    }
    const child = spawn(command, args, {
      cwd,
      env: Object.fromEntries(Object.entries(process.env).filter(([key]) => SAFE_ENV_KEYS.has(key.toUpperCase()))),
      shell: false,
      windowsHide: true,
      stdio: ["ignore", "pipe", "pipe"]
    });
    const stdout = [];
    const stderr = [];
    let bytes = 0;
    let settled = false;
    let timer;
    const done = (error, result) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      signal?.removeEventListener("abort", abort);
      if (error) reject(error);
      else resolve(result);
    };
    const abort = () => {
      child.kill("SIGTERM");
      done(signal.reason ?? new Error("Command cancelled."));
    };
    signal?.addEventListener("abort", abort, { once: true });
    const collect = (target, chunk) => {
      bytes += chunk.length;
      if (bytes > MAX_OUTPUT_BYTES) {
        child.kill("SIGTERM");
        done(new Error("Command output exceeded MAX's 120 KiB limit."));
        return;
      }
      target.push(chunk);
    };
    child.stdout.on("data", (chunk) => collect(stdout, chunk));
    child.stderr.on("data", (chunk) => collect(stderr, chunk));
    child.once("error", (error) => done(new Error("Could not start " + command + ": " + error.message)));
    child.once("close", (code, exitSignal) => done(null, {
      exitCode: code ?? 1,
      signal: exitSignal,
      stdout: Buffer.concat(stdout).toString("utf8"),
      stderr: Buffer.concat(stderr).toString("utf8")
    }));
    timer = setTimeout(() => {
      child.kill("SIGTERM");
      done(new Error("Command timed out after " + timeoutMs + " ms."));
    }, timeoutMs);
    timer.unref?.();
  });
}

export async function registerTerminalTool({ registry, config, root, audit = async () => {} } = {}) {
  if (!registry || typeof registry.register !== "function") throw new TypeError("Terminal tool requires MAX's tool registry.");
  const { workspace, resolvePath } = await createWorkspaceGuard(config, root);

  registry.register({
    id: "max.terminal.run",
    description: "Run a bounded developer command in the MAX workspace without a shell. Only allowlisted executable names are accepted.",
    effect: "reversible_local_write",
    timeoutMs: config.tools?.terminalTimeoutMs ?? 30_000,
    parameters: { type: "object", properties: {
      command: { type: "string", enum: [...COMMANDS] },
      args: { type: "array", items: { type: "string", maxLength: 1000 }, maxItems: 80 },
      cwd: { type: "string" },
      timeoutMs: { type: "integer", minimum: 1000, maximum: 120000 }
    }, required: ["command", "args"], additionalProperties: false },
    handler: async ({ command, args, cwd = ".", timeoutMs = 30_000 }, context) => {
      if (!COMMANDS.has(command)) throw new Error("Executable is not in MAX's command allowlist.");
      if (!Array.isArray(args) || args.length > 80 || args.some((arg) => typeof arg !== "string" || arg.length > 1000)) {
        throw new TypeError("Command args must be up to 80 strings, each no longer than 1000 characters.");
      }
      const normalized = args.map((value) => value.trim());
      const joined = normalized.join(" ").toLowerCase();
      if (command === "git" && /(?:reset\s+--hard|clean\s+-[a-z]*f|checkout\s+--\s+\.|push\s+--force|branch\s+-d)/i.test(joined)) {
        throw new Error("MAX blocked a destructive git command.");
      }
      if (normalized.some((arg) => /(^|[\\/])(?:\.env(?:\..*)?|\.ssh|secrets?|credentials?|private)(?:$|[\\/])/i.test(arg) || /\.(?:pem|key|p12|pfx|keystore|jks)$/i.test(arg))) {
        throw new Error("MAX blocked a terminal argument that targets a credential or private-key path.");
      }
      const selected = await resolvePath(cwd);
      const info = await stat(selected.absolute);
      if (!info.isDirectory()) throw new Error("Command working directory is not a workspace folder.");
      const limit = Math.max(1000, Math.min(120_000, Number(timeoutMs) || 30_000));
      const result = await runProcess({ command, args: normalized, cwd: selected.absolute, timeoutMs: limit, signal: context.signal });
      await audit({
        event: "terminal_command_completed", command, cwd: selected.relative,
        exitCode: result.exitCode, status: result.exitCode === 0 ? "completed" : "failed"
      });
      return result;
    }
  });
}
