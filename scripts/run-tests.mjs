import { readdir } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { spawnSync } from "node:child_process";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const TEST_ROOT = path.join(ROOT, "max-core", "test");

async function collect(directory) {
  const files = [];
  for (const entry of await readdir(directory, { withFileTypes: true })) {
    const full = path.join(directory, entry.name);
    if (entry.isDirectory()) files.push(...await collect(full));
    else if (entry.isFile() && entry.name.endsWith(".test.mjs")) files.push(full);
  }
  return files.sort();
}

const tests = await collect(TEST_ROOT);
if (!tests.length) {
  console.error("No MAX tests were found.");
  process.exitCode = 1;
} else {
  console.log("Running " + tests.length + " MAX test files.");
  const result = spawnSync(process.execPath, ["--test", ...tests], {
    cwd: ROOT,
    env: process.env,
    stdio: "inherit"
  });
  process.exitCode = result.status ?? 1;
}
