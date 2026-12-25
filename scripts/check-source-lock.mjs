import { execFileSync } from "node:child_process";
import { access, readdir, readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const lockPath = path.join(root, "UPSTREAMS.lock.json");
const REQUIRED = {
  kunomax: ["LICENSE", "pyproject.toml", "run_agent.py", "agent", "tools", "providers", "skills", "terminal_backends", "speech"],
  aurotrone: ["LICENSE", "package.json", "aurotrone.mjs", "src", "packages", "extensions", "apps"]
};

async function walkCount(directory) {
  let total = 0;
  for (const entry of await readdir(directory, { withFileTypes: true })) {
    if (entry.name === ".git") continue;
    const fullPath = path.join(directory, entry.name);
    if (entry.isDirectory()) total += await walkCount(fullPath);
    else if (entry.isFile() || entry.isSymbolicLink()) total += 1;
  }
  return total;
}

try {
  const lock = JSON.parse(await readFile(lockPath, "utf8"));
  const expectedNames = Object.keys(REQUIRED).sort();
  const lockNames = Object.keys(lock.sources ?? {}).sort();
  if (JSON.stringify(lockNames) !== JSON.stringify(expectedNames)) {
    throw new Error("UPSTREAMS.lock.json must contain exactly the Kunomax and Aurotrone source records.");
  }

  for (const [name, requiredPaths] of Object.entries(REQUIRED)) {
    const entry = lock.sources[name];
    for (const field of ["commit", "source_tree", "destination_tree"]) {
      if (!/^[a-f0-9]{40}$/i.test(String(entry[field] ?? ""))) {
        throw new Error("Invalid " + field + " SHA for " + name);
      }
    }
    if (!entry.path || !entry.repository) throw new Error("Incomplete upstream record for " + name);

    const moduleRoot = path.resolve(root, entry.path);
    if (!moduleRoot.startsWith(path.join(root, "modules") + path.sep)) {
      throw new Error("Source path for " + name + " must remain inside modules/.");
    }

    for (const requiredPath of requiredPaths) {
      await access(path.join(moduleRoot, requiredPath));
    }

    const actualCount = await walkCount(moduleRoot);
    if (!Number.isInteger(entry.tracked_paths) || entry.tracked_paths !== actualCount) {
      throw new Error(name + " imported path count mismatch: lock says " + entry.tracked_paths + ", found " + actualCount);
    }

    const actualTree = execFileSync("git", ["rev-parse", "HEAD:" + entry.path], {
      cwd: root,
      encoding: "utf8"
    }).trim();
    if (entry.source_tree.toLowerCase() !== entry.destination_tree.toLowerCase()) {
      throw new Error(name + " source/destination tree SHAs differ; imported files are not an exact source snapshot.");
    }
    if (actualTree.toLowerCase() !== entry.destination_tree.toLowerCase()) {
      throw new Error(name + " destination tree mismatch: lock says " + entry.destination_tree + ", Git contains " + actualTree);
    }

    console.log(name + ": required paths, " + actualCount + " tracked paths and destination tree verified.");
  }

  console.log("MAX source integrity checks passed for both complete incorporated projects.");
} catch (error) {
  console.error("Source integrity check failed: " + error.message);
  process.exitCode = 1;
}
