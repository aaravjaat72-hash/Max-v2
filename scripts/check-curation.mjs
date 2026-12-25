import { access, readFile, readdir } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const REQUIRED = [
  "max-core/src/agent/loop.mjs",
  "max-core/src/agent/orchestrator.mjs",
  "max-core/src/agent/coordinator.mjs",
  "max-core/src/memory/store.mjs",
  "max-core/src/memory/advanced.mjs",
  "max-core/src/providers/router.mjs",
  "max-core/src/tools/registry.mjs",
  "max-core/src/tools/workspace/files.mjs",
  "max-core/src/tools/terminal/runner.mjs",
  "max-core/src/tools/browser/cdp.mjs",
  "max-core/src/tools/web/research.mjs",
  "max-core/src/automation/scheduler.mjs",
  "max-core/src/channels/telegram.mjs",
  "max-core/test/channels/telegram.test.mjs",
  "max-core/test/automation/scheduler.test.mjs",
  "max-core/test/tools/web-research.test.mjs",
  "max-core/src/runtime/factory.mjs",
  "max-core/src/api/server.mjs",
  "max-core/src/security/policy.mjs",
  "max-core/src/storage/task-ledger.mjs",
  "max-core/test/agent",
  "max-core/test/memory",
  "max-ui/index.html",
  "config/max.example.json",
  "SOURCE_SELECTION.lock.json"
];
const FORBIDDEN = [
  "modules",
  "max-core/src/native-runtime.mjs",
  "max-core/src/native-tools.mjs",
  "max-core/src/hybrid-engine.mjs",
  "UPSTREAMS.lock.json",
  "scripts/import-sources.sh",
  "scripts/check-source-lock.mjs"
];

async function walk(directory) {
  const files = [];
  for (const entry of await readdir(directory, { withFileTypes: true })) {
    const full = path.join(directory, entry.name);
    if (entry.isDirectory()) files.push(...await walk(full));
    else if (entry.isFile() && full.endsWith(".mjs")) files.push(full);
  }
  return files;
}

for (const relative of REQUIRED) {
  try { await access(path.join(ROOT, relative)); }
  catch { throw new Error("Required MAX component is missing: " + relative); }
}
for (const relative of FORBIDDEN) {
  try {
    await access(path.join(ROOT, relative));
    throw new Error("Duplicate/upstream bundle path must not exist in the universal repo: " + relative);
  } catch (error) {
    if (error.code !== "ENOENT") throw error;
  }
}

const sourceFiles = await walk(path.join(ROOT, "max-core", "src"));
const source = await Promise.all(sourceFiles.map((file) => readFile(file, "utf8")));
const definitions = [
  ["memory store", /export function createMemoryStore\s*\(/g],
  ["agent loop", /export async function runAgentLoop\s*\(/g],
  ["tool registry", /export class MaxToolRegistry\s*\{/g],
  ["orchestrator", /export class MaxOrchestrator\s*\{/g]
];
for (const [label, pattern] of definitions) {
  const count = source.reduce((total, content) => total + [...content.matchAll(pattern)].length, 0);
  if (count !== 1) throw new Error("Expected one canonical " + label + "; found " + count + ".");
}
console.log("MAX curation check passed: one runtime, one implementation per core capability, no upstream source-tree copies.");
