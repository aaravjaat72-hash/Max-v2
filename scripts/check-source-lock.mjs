import { readFile } from "node:fs/promises";
import { access } from "node:fs/promises";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const lockPath = path.join(root, "UPSTREAMS.lock.json");

try {
  const raw = await readFile(lockPath, "utf8");
  const lock = JSON.parse(raw);
  for (const [name, entry] of Object.entries(lock.sources ?? {})) {
    if (!entry.commit || !/^[a-f0-9]{40}$/i.test(entry.commit)) {
      throw new Error(`Invalid upstream commit SHA for ${name}`);
    }
    if (!entry.path || !entry.repository || !entry.tree || !/^[a-f0-9]{40}$/i.test(entry.tree)) {
      throw new Error(`Incomplete upstream record or tree SHA for ${name}`);
    }
    await access(path.join(root, entry.path, "LICENSE"));
    const importedTree = execFileSync("git", ["rev-parse", `HEAD:${entry.path}`], {
      cwd: root,
      encoding: "utf8"
    }).trim();
    if (importedTree.toLowerCase() !== entry.tree.toLowerCase()) {
      throw new Error(`Imported source tree differs from the locked upstream tree for ${name}: expected ${entry.tree}, found ${importedTree}`);
    }
  }
  console.log("Source lock, upstream licenses and exact imported tree hashes are verified.");
} catch (error) {
  console.error(`Source lock check failed: ${error.message}`);
  process.exitCode = 1;
}
