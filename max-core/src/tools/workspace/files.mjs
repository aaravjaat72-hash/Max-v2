import { randomUUID } from "node:crypto";
import { mkdir, readFile, readdir, realpath, rename, stat, writeFile } from "node:fs/promises";
import path from "node:path";
import { createWorkspaceGuard, isInside, rejectSecretPath, requireBoundedText } from "./security.mjs";

const MAX_FILE_BYTES = 500_000;

export async function registerWorkspaceTools({ registry, config, root, audit = async () => {} } = {}) {
  if (!registry || typeof registry.register !== "function") throw new TypeError("Workspace tools require MAX's tool registry.");
  const { workspace, resolvePath } = await createWorkspaceGuard(config, root);

  registry.register({
    id: "max.workspace.list",
    description: "List files and folders in the current MAX workspace. Credential and private-key paths are excluded.",
    effect: "read_only",
    parameters: { type: "object", properties: {
      path: { type: "string", description: "Relative directory path; use . for the workspace root." },
      maxEntries: { type: "integer", minimum: 1, maximum: 200 }
    }, required: ["path"], additionalProperties: false },
    handler: async ({ path: inputPath, maxEntries = 100 }) => {
      const selected = await resolvePath(inputPath);
      const info = await stat(selected.absolute);
      if (!info.isDirectory()) throw new Error("The requested workspace path is not a directory.");
      const entries = await readdir(selected.absolute, { withFileTypes: true });
      return entries.filter((entry) => {
        try { rejectSecretPath(path.join(selected.relative, entry.name)); return true; }
        catch { return false; }
      }).slice(0, Math.max(1, Math.min(200, Number(maxEntries) || 100)))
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
      const selected = await resolvePath(inputPath);
      const info = await stat(selected.absolute);
      if (!info.isFile()) throw new Error("The requested workspace path is not a regular file.");
      const limit = Math.max(1, Math.min(MAX_FILE_BYTES, Number(maxBytes) || 120_000));
      if (info.size > limit) throw new Error("File exceeds the requested read limit of " + limit + " bytes.");
      return { path: selected.relative, content: await readFile(selected.absolute, "utf8"), bytes: info.size };
    }
  });

  registry.register({
    id: "max.workspace.write",
    description: "Create or replace a UTF-8 text file inside the MAX workspace. Writes are atomic, bounded and audited.",
    effect: "reversible_local_write",
    parameters: { type: "object", properties: {
      path: { type: "string" }, content: { type: "string", maxLength: 200000 }
    }, required: ["path", "content"], additionalProperties: false },
    handler: async ({ path: inputPath, content }) => {
      requireBoundedText(content, 200_000, "File content");
      const selected = await resolvePath(inputPath, { allowMissing: true });
      await mkdir(path.dirname(selected.absolute), { recursive: true });
      const parent = await realpath(path.dirname(selected.absolute));
      if (!isInside(workspace, parent)) throw new Error("Write parent escaped the configured workspace.");
      const destination = path.join(parent, path.basename(selected.absolute));
      const temporary = destination + ".max-tmp-" + randomUUID();
      await writeFile(temporary, content, { encoding: "utf8", mode: 0o600, flag: "wx" });
      try { await rename(temporary, destination); }
      catch (error) { await import("node:fs/promises").then(({ rm }) => rm(temporary, { force: true })); throw error; }
      await audit({ event: "workspace_file_written", path: selected.relative, status: "completed" });
      return { path: selected.relative, bytes: Buffer.byteLength(content, "utf8"), status: "written" };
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
      requireBoundedText(oldText, 50_000, "oldText");
      if (typeof newText !== "string" || Buffer.byteLength(newText, "utf8") > 100_000) throw new RangeError("newText exceeds its size limit.");
      const selected = await resolvePath(inputPath);
      const source = await readFile(selected.absolute, "utf8");
      const first = source.indexOf(oldText);
      if (first < 0) throw new Error("oldText was not found in the file.");
      if (source.indexOf(oldText, first + oldText.length) >= 0) throw new Error("oldText occurs more than once; provide a more specific patch.");
      const next = source.slice(0, first) + newText + source.slice(first + oldText.length);
      if (Buffer.byteLength(next, "utf8") > MAX_FILE_BYTES) throw new Error("Patched file exceeds MAX's size limit.");
      const temporary = selected.absolute + ".max-tmp-" + randomUUID();
      await writeFile(temporary, next, { encoding: "utf8", mode: 0o600, flag: "wx" });
      try { await rename(temporary, selected.absolute); }
      catch (error) { await import("node:fs/promises").then(({ rm }) => rm(temporary, { force: true })); throw error; }
      await audit({ event: "workspace_file_patched", path: selected.relative, status: "completed" });
      return { path: selected.relative, status: "patched", bytes: Buffer.byteLength(next, "utf8") };
    }
  });
}
