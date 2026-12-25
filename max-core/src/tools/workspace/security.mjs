import { mkdir, realpath } from "node:fs/promises";
import path from "node:path";

const SECRET_PART = /^(?:\.env(?:\..*)?|\.ssh|\.gnupg|secrets?|credentials?|private|certificates?)$/i;
const SECRET_EXT = /\.(?:pem|key|p12|pfx|keystore|jks)$/i;

export function isInside(root, candidate) {
  const relative = path.relative(root, candidate);
  return relative === "" || (!relative.startsWith(".." + path.sep) && relative !== ".." && !path.isAbsolute(relative));
}

export function rejectSecretPath(relative) {
  const parts = relative.split(/[\\/]+/).filter(Boolean);
  if (parts.some((part) => SECRET_PART.test(part)) || SECRET_EXT.test(parts.at(-1) ?? "")) {
    throw new Error("MAX blocked access to a credential or private-key path.");
  }
}

export async function createWorkspaceGuard(config = {}, repositoryRoot = process.cwd()) {
  const configured = path.resolve(repositoryRoot, config.runtime?.workspaceRoot ?? ".");
  await mkdir(configured, { recursive: true });
  const workspace = await realpath(configured);

  async function resolvePath(input, { allowMissing = false } = {}) {
    if (typeof input !== "string" || !input.trim() || path.isAbsolute(input)) {
      throw new TypeError("A non-empty relative workspace path is required.");
    }
    const relative = input.trim();
    rejectSecretPath(relative);
    const absolute = path.resolve(workspace, relative);
    if (!isInside(workspace, absolute)) throw new Error("Workspace path escapes the configured workspace.");
    try {
      const actual = await realpath(absolute);
      if (!isInside(workspace, actual)) throw new Error("Symlink resolves outside the configured workspace.");
      return { absolute: actual, relative };
    } catch (error) {
      if (!allowMissing || error.code !== "ENOENT") throw error;
      let ancestor = path.dirname(absolute);
      while (true) {
        try {
          const existing = await realpath(ancestor);
          if (!isInside(workspace, existing)) throw new Error("Workspace parent resolves outside the configured workspace.");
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

  return { workspace, resolvePath };
}

export function requireBoundedText(value, limit, field) {
  if (typeof value !== "string" || !value.trim()) throw new TypeError(field + " is required.");
  if (Buffer.byteLength(value, "utf8") > limit) throw new RangeError(field + " exceeds its size limit.");
  return value;
}
