import { readFile } from "node:fs/promises";
import { access } from "node:fs/promises";
import path from "node:path";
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
    if (!entry.path || !entry.repository) {
      throw new Error(`Incomplete upstream record for ${name}`);
    }
    await access(path.join(root, entry.path, "LICENSE"));
  }
  console.log("Source lock and upstream license files are present.");
} catch (error) {
  console.error(`Source lock check failed: ${error.message}`);
  process.exitCode = 1;
}
