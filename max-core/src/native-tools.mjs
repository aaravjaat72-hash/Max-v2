import { spawn } from "node:child_process";
import { mkdir, readFile, realpath, rename, stat, writeFile, readdir } from "node:fs/promises";
import path from "node:path";
import { randomUUID } from "node:crypto";
import { listBrowserTabs, browserSnapshot, browserNavigate, browserClick, browserType } from "./browser-cdp.mjs";

const SECRET_PART = /^(?:\.env(?:\..*)?|\.ssh|\.gnupg|secrets?|credentials?|private|certificates?)$/i;
const SECRET_EXT = /\.(?:pem|key|p12|pfx|keystore|jks)$/i;
const MAX_FILE_BYTES = 500_000;
const MAX_OUTPUT_BYTES = 120_000;
const COMMANDS = new Set(["git", "node", "npm", "pnpm", "python", "python3", "uv", "pytest", "ruff", "ls", "pwd", "find", "grep", "rg", "cat", "head", "tail", "wc", "mkdir"]);

function isInside(root, candidate) {
  const relative = path.relative(root, candidate);
  return relative === "" || (!relative.startsWith(".." + path.sep) && relative !== ".." && !path.isAbsolute(relative));
}
function rejectSecretPath(relative) {
  const parts = relative.split(/[\\/]+/).filter(Boolean);
  if (parts.some((part) => SECRET_PART.test(part)) || SECRET_EXT.test(parts.at(-1) ?? "")) {
    throw new Error("MAX blocked access to a credential or private-key path.");
  }
}
function requireRelative(input) {
  if (typeof input !== "string" || !input.trim() || path.isAbsolute(input)) {
    throw new TypeError("A non-empty relative workspace path is required.");
  }
  return input.trim();
}
async function checkedPath(root, input, { allowMissing = false } = {}) {
  const relative = requireRelative(input);
  rejectSecretPath(relative);
  const absolute = path.resolve(root, relative);
  if (!isInside(root, absolute)) throw new Error("Workspace path escapes the configured workspace.");
  try {
    const actual = await realpath(absolute);
    if (!isInside(root, actual)) throw new Error("Symlink resolves outside the configured workspace.");
    return { absolute: actual, relative };
  } catch (error) {
    if (!allowMissing || error.code !== "ENOENT") throw error;
    let ancestor = path.dirname(absolute);
    while (true) {
      try {
        const actualAncestor = await realpath(ancestor);
        if (!isInside(root, actualAncestor)) throw new Error("Workspace parent resolves outside the configured workspace.");
        return { absolute, relative };
      } catch (parentError) {
        if (parentError.code !== "ENOENT") throw parentError;
        const next = path.dirname(ancestor);
        if (next === ancestor) throw new Error("No valid workspace parent exists.");
        ancestor = next;
      }
    }
  }
}
async function safeWorkspace(config, root) {
  const configured = path.resolve(root, config.runtime?.workspaceRoot ?? ".");
  await mkdir(configured, { recursive: true });
  return realpath(configured);
}
function boundedText(value, limit, field) {
  if (typeof value !== "string" || !value.trim()) throw new TypeError(field + " is required.");
  if (Buffer.byteLength(value, "utf8") > limit) throw new RangeError(field + " exceeds its size limit.");
  return value;
}
function runProcess({ command, args, cwd, timeoutMs, signal }) {
  return new Promise((resolve, reject) => {
    const child = spawn(command, args, {
      cwd, env: process.env, shell: false, windowsHide: true,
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
      exitCode: code ?? 1, signal: exitSignal,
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

export async function registerNativeTools({ registry, config, root, memory, audit = async () => {} } = {}) {
  if (!registry || typeof registry.register !== "function") throw new TypeError("Native tools require MAX's tool registry.");
  const workspace = await safeWorkspace(config, root);

  registry.register({
    id: "max.workspace.list",
    description: "List files and folders in the current MAX workspace. Hidden credentials and private key paths are excluded.",
    effect: "read_only",
    parameters: { type: "object", properties: {
      path: { type: "string", description: "Relative directory path; use . for the workspace root." },
      maxEntries: { type: "integer", minimum: 1, maximum: 200 }
    }, required: ["path"], additionalProperties: false },
    handler: async ({ path: inputPath, maxEntries = 100 }) => {
      const selected = await checkedPath(workspace, inputPath);
      const info = await stat(selected.absolute);
      if (!info.isDirectory()) throw new Error("The requested workspace path is not a directory.");
      const entries = await readdir(selected.absolute, { withFileTypes: true });
      return entries.filter((entry) => !SECRET_PART.test(entry.name) && !SECRET_EXT.test(entry.name))
        .slice(0, Math.max(1, Math.min(200, Number(maxEntries) || 100)))
        .map((entry) => ({ name: entry.name, type: entry.isDirectory() ? "directory" : entry.isFile() ? "file" : "other" }));
    }
  });

  registry.register({
    id: "max.workspace.read",
    description: "Read a UTF-8 text file inside the current MAX workspace. Credential files, private keys and paths outside the workspace are blocked.",
    effect: "read_only",
    parameters: { type: "object", properties: {
      path: { type: "string" }, maxBytes: { type: "integer", minimum: 1, maximum: MAX_FILE_BYTES }
    }, required: ["path"], additionalProperties: false },
    handler: async ({ path: inputPath, maxBytes = 120_000 }) => {
      const selected = await checkedPath(workspace, inputPath);
      const info = await stat(selected.absolute);
      if (!info.isFile()) throw new Error("The requested workspace path is not a regular file.");
      const limit = Math.max(1, Math.min(MAX_FILE_BYTES, Number(maxBytes) || 120_000));
      if (info.size > limit) throw new Error("File exceeds the requested read limit of " + limit + " bytes.");
      return { path: selected.relative, content: await readFile(selected.absolute, "utf8"), bytes: info.size };
    }
  });

  registry.register({
    id: "max.workspace.write",
    description: "Create or replace a UTF-8 text file inside the current MAX workspace. This is a reversible local write and is audited.",
    effect: "reversible_local_write",
    parameters: { type: "object", properties: {
      path: { type: "string" }, content: { type: "string", maxLength: 200000 }
    }, required: ["path", "content"], additionalProperties: false },
    handler: async ({ path: inputPath, content: fileContent }) => {
      boundedText(fileContent, 200_000, "File content");
      const selected = await checkedPath(workspace, inputPath, { allowMissing: true });
      await mkdir(path.dirname(selected.absolute), { recursive: true });
      const parent = await realpath(path.dirname(selected.absolute));
      if (!isInside(workspace, parent)) throw new Error("Write parent escaped the configured workspace.");
      const destination = path.join(parent, path.basename(selected.absolute));
      const temporary = destination + ".max-tmp-" + randomUUID();
      await writeFile(temporary, fileContent, { encoding: "utf8", mode: 0o600, flag: "wx" });
      await rename(temporary, destination);
      await audit({ event: "workspace_file_written", path: selected.relative, status: "completed" });
      return { path: selected.relative, bytes: Buffer.byteLength(fileContent, "utf8"), status: "written" };
    }
  });

  registry.register({
    id: "max.workspace.patch",
    description: "Replace one unique exact text occurrence in a workspace file. Refuses ambiguous or missing matches.",
    effect: "reversible_local_write",
    parameters: { type: "object", properties: {
      path: { type: "string" }, oldText: { type: "string" }, newText: { type: "string" }
    }, required: ["path", "oldText", "newText"], additionalProperties: false },
    handler: async ({ path: inputPath, oldText, newText }) => {
      boundedText(oldText, 50_000, "oldText");
      if (typeof newText !== "string" || Buffer.byteLength(newText, "utf8") > 100_000) throw new RangeError("newText exceeds its size limit.");
      const selected = await checkedPath(workspace, inputPath);
      const source = await readFile(selected.absolute, "utf8");
      const first = source.indexOf(oldText);
      if (first < 0) throw new Error("oldText was not found in the file.");
      if (source.indexOf(oldText, first + oldText.length) >= 0) throw new Error("oldText occurs more than once; provide a more specific patch.");
      const next = source.slice(0, first) + newText + source.slice(first + oldText.length);
      if (Buffer.byteLength(next, "utf8") > MAX_FILE_BYTES) throw new Error("Patched file exceeds MAX's size limit.");
      const temporary = selected.absolute + ".max-tmp-" + randomUUID();
      await writeFile(temporary, next, { encoding: "utf8", mode: 0o600, flag: "wx" });
      await rename(temporary, selected.absolute);
      await audit({ event: "workspace_file_patched", path: selected.relative, status: "completed" });
      return { path: selected.relative, status: "patched", bytes: Buffer.byteLength(next, "utf8") };
    }
  });

  registry.register({
    id: "max.terminal.run",
    description: "Run a bounded developer command in the MAX workspace without a shell. Only allowlisted executable names are accepted; destructive git commands are blocked.",
    effect: "reversible_local_write",
    timeoutMs: config.tools?.terminalTimeoutMs ?? 30_000,
    parameters: { type: "object", properties: {
      command: { type: "string", enum: [...COMMANDS] },
      args: { type: "array", items: { type: "string", maxLength: 1000 }, maxItems: 80 },
      cwd: { type: "string" }, timeoutMs: { type: "integer", minimum: 1000, maximum: 120000 }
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
      const selected = await checkedPath(workspace, cwd);
      const info = await stat(selected.absolute);
      if (!info.isDirectory()) throw new Error("Command working directory is not a workspace folder.");
      const limit = Math.max(1000, Math.min(120_000, Number(timeoutMs) || 30_000));
      const result = await runProcess({ command, args: normalized, cwd: selected.absolute, timeoutMs: limit, signal: context.signal });
      await audit({ event: "terminal_command_completed", command, cwd: selected.relative, exitCode: result.exitCode, status: result.exitCode === 0 ? "completed" : "failed" });
      return result;
    }
  });

  registry.register({
    id: "max.memory.search",
    description: "Search MAX's single canonical persistent memory using relevance ranking and optional model-sharing restrictions.",
    effect: "read_only",
    parameters: { type: "object", properties: {
      query: { type: "string", maxLength: 1000 },
      scope: { type: "string", enum: ["user", "project", "session", "episodic", "procedural"] },
      project: { type: "string" }, sessionId: { type: "string" },
      limit: { type: "integer", minimum: 1, maximum: 100 },
      shareWithModelsOnly: { type: "boolean" }
    }, additionalProperties: false },
    handler: async (input) => memory.search(input)
  });
  registry.register({
    id: "max.memory.remember",
    description: "Save one durable memory or user-profile fact in MAX's curated memory store. Save only stable, reusable information, never credentials or secrets.",
    effect: "reversible_local_write",
    parameters: { type: "object", properties: {
      scope: { type: "string", enum: ["user", "project", "session", "episodic", "procedural"] },
      content: { type: "string", maxLength: 10000 }, project: { type: "string" },
      source: { type: "string" }, tags: { type: "array", items: { type: "string" }, maxItems: 20 },
      shareWithModels: { type: "boolean" }
    }, required: ["scope", "content"], additionalProperties: false },
    handler: async (input) => memory.remember({ ...input, source: input.source ?? "max_agent" })
  });
  registry.register({
    id: "max.memory.manage",
    description: "Apply an owner-approved atomic batch to MAX curated memory. Supports add, patch and remove; all operations commit together or not at all.",
    effect: "credential_change",
    parameters: { type: "object", properties: {
      target: { type: "string", enum: ["memory", "user"] },
      operations: { type: "array", minItems: 1, maxItems: 32, items: {
        type: "object", properties: {
          action: { type: "string", enum: ["add", "patch", "remove"] },
          content: { type: "string" }, old_text: { type: "string" }
        }, required: ["action"], additionalProperties: false
      } }
    }, required: ["target", "operations"], additionalProperties: false },
    handler: async ({ target, operations }) => memory.applyBatch(target, operations, { ownerAuthorized: true })
  });

  const cdpUrl = config.browser?.cdpUrl ?? "http://127.0.0.1:9222";
  registry.register({
    id: "max.browser.tabs",
    description: "List open local Chrome/Chromium pages through the browser's DevTools Protocol.",
    effect: "read_only",
    parameters: { type: "object", properties: {}, additionalProperties: false },
    handler: async () => listBrowserTabs(cdpUrl)
  });
  registry.register({
    id: "max.browser.snapshot",
    description: "Read a bounded text and controls snapshot of an open local browser tab.",
    effect: "read_only",
    parameters: { type: "object", properties: { tabId: { type: "string" } }, required: ["tabId"], additionalProperties: false },
    handler: async ({ tabId }) => browserSnapshot({ cdpUrl, tabId })
  });
  registry.register({
    id: "max.browser.navigate",
    description: "Navigate a local Chrome/Chromium tab to an HTTP or HTTPS URL.",
    effect: "read_only",
    parameters: { type: "object", properties: { tabId: { type: "string" }, url: { type: "string", format: "uri" } }, required: ["tabId", "url"], additionalProperties: false },
    handler: async ({ tabId, url }) => browserNavigate({ cdpUrl, tabId, url })
  });
  registry.register({
    id: "max.browser.click",
    description: "Click a non-submitting and non-consequential element by CSS selector. Purchase, delete, send, submit and similar form actions are blocked.",
    effect: "read_only",
    parameters: { type: "object", properties: { tabId: { type: "string" }, selector: { type: "string", maxLength: 500 } }, required: ["tabId", "selector"], additionalProperties: false },
    handler: async ({ tabId, selector }) => browserClick({ cdpUrl, tabId, selector })
  });
  registry.register({
    id: "max.browser.type",
    description: "Type ordinary text into a visible non-password and non-file input or editable element in a local browser tab.",
    effect: "reversible_local_write",
    parameters: { type: "object", properties: { tabId: { type: "string" }, selector: { type: "string", maxLength: 500 }, text: { type: "string", maxLength: 8000 } }, required: ["tabId", "selector", "text"], additionalProperties: false },
    handler: async ({ tabId, selector, text }) => browserType({ cdpUrl, tabId, selector, text })
  });
}
