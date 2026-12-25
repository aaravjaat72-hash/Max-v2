import { randomUUID } from "node:crypto";
import { access, appendFile, chmod, mkdir, readFile, rename, writeFile } from "node:fs/promises";
import path from "node:path";

const MEMORY_TYPES = new Set([
  "user_preference",
  "project",
  "decision",
  "task_result",
  "note",
  "skill",
]);
const SENSITIVITY_LEVELS = new Set(["normal", "private", "sensitive"]);

function normalizeMetadata(value) {
  if (value === undefined) return {};
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    throw new TypeError("Memory metadata must be a JSON object.");
  }
  const encoded = JSON.stringify(value);
  if (Buffer.byteLength(encoded, "utf8") > 4_096) {
    throw new RangeError("Memory metadata exceeds 4 KiB.");
  }
  return JSON.parse(encoded);
}

function normalizeRecord(input, { allowSensitiveFacts }) {
  if (!input || typeof input !== "object" || Array.isArray(input)) {
    throw new TypeError("Memory entry must be an object.");
  }
  const type = String(input.type ?? "note").trim().toLowerCase();
  const content = typeof input.content === "string" ? input.content.trim() : "";
  const source = typeof input.source === "string" ? input.source.trim() : "";
  const sensitivity = String(input.sensitivity ?? "normal").trim().toLowerCase();
  const tags = Array.isArray(input.tags)
    ? input.tags.filter((tag) => typeof tag === "string").map((tag) => tag.trim()).filter(Boolean).slice(0, 20)
    : [];

  if (!MEMORY_TYPES.has(type)) throw new TypeError("Unsupported memory type.");
  if (!content || content.length > 10_000) throw new RangeError("Memory content must contain 1 to 10000 characters.");
  if (!source || source.length > 256) throw new TypeError("Memory source is required and must be at most 256 characters.");
  if (!SENSITIVITY_LEVELS.has(sensitivity)) throw new TypeError("Unsupported memory sensitivity level.");
  if (sensitivity === "sensitive" && !allowSensitiveFacts) {
    throw new Error("Sensitive memory is disabled by MAX policy.");
  }
  const metadata = normalizeMetadata(input.metadata);
  const searchable = content + " " + JSON.stringify(metadata);
  const credentialPattern = /(?:api[_-]?key|access[_-]?token|refresh[_-]?token|client[_-]?secret|password|auth[_-]?token)\s*[:=]\s*[^\s,;]{8,}|\bsk-[A-Za-z0-9_-]{20,}\b|\bgh[pousr]_[A-Za-z0-9]{20,}\b|\bxox[baprs]-[A-Za-z0-9-]{20,}\b/i;
  if (credentialPattern.test(searchable)) {
    throw new Error("Credential-like content cannot be stored in MAX memory.");
  }

  return {
    id: randomUUID(),
    type,
    content,
    source,
    sensitivity,
    shareWithModels: sensitivity === "normal" && input.shareWithModels === true,
    tags,
    project: typeof input.project === "string" ? input.project.trim().slice(0, 160) : "",
    sessionId: typeof input.sessionId === "string" ? input.sessionId.trim().slice(0, 160) : "",
    metadata,
    createdAt: new Date().toISOString(),
  };
}

async function readRecords(filePath) {
  let raw;
  try {
    raw = await readFile(filePath, "utf8");
  } catch (error) {
    if (error.code === "ENOENT") return [];
    throw error;
  }
  const records = [];
  for (const line of raw.split(/\r?\n/)) {
    if (!line.trim()) continue;
    try {
      const value = JSON.parse(line);
      if (value && typeof value.id === "string" && typeof value.content === "string") {
        records.push(value);
      }
    } catch {
      // Ignore a truncated/corrupt JSONL row; preserve the other records.
    }
  }
  return records;
}

export function createMemoryStore({
  filePath,
  allowSensitiveFacts = false,
  retentionDays = 365,
} = {}) {
  if (!filePath) throw new TypeError("Memory store filePath is required.");
  const absolutePath = path.resolve(filePath);
  const retentionMs = Math.max(1, Math.min(3_650, Number(retentionDays) || 365)) * 86_400_000;

  async function ensureDirectory() {
    await mkdir(path.dirname(absolutePath), { recursive: true, mode: 0o700 });
  }

  return {
    filePath: absolutePath,

    async remember(input) {
      const record = normalizeRecord(input, { allowSensitiveFacts });
      await ensureDirectory();
      await appendFile(absolutePath, `${JSON.stringify(record)}\n`, {
        encoding: "utf8",
        mode: 0o600,
      });
      await chmod(absolutePath, 0o600);
      return record;
    },

    async search({ query = "", type, project, shareWithModelsOnly = false, limit = 20 } = {}) {
      const normalizedQuery = String(query).trim().toLowerCase();
      if (normalizedQuery.length > 1_000) throw new RangeError("Memory query exceeds 1000 characters.");
      const safeLimit = Math.max(1, Math.min(100, Number(limit) || 20));
      const cutoff = Date.now() - retentionMs;
      const records = await readRecords(absolutePath);
      const stopWords = new Set(["the", "and", "for", "with", "that", "this", "from", "into", "about", "what", "when", "where", "how", "are", "was", "were", "you", "your"]);
      const tokens = [...new Set(normalizedQuery.split(/\s+/).filter((token) => token.length > 2 && !stopWords.has(token)))];

      return records
        .map((record) => {
          const created = Date.parse(record.createdAt ?? "");
          if (Number.isFinite(created) && created < cutoff) return null;
          if (type && record.type !== type) return null;
          if (project && record.project !== project) return null;
          if (shareWithModelsOnly && record.shareWithModels !== true) return null;
          if (shareWithModelsOnly && record.sensitivity !== "normal") return null;
          const haystack = [
            record.content,
            record.type,
            record.source,
            record.project,
            ...(Array.isArray(record.tags) ? record.tags : []),
          ].join(" ").toLowerCase();
          const score = tokens.length
            ? tokens.reduce((total, token) => total + (haystack.includes(token) ? 1 : 0), 0)
            : 0;
          if (tokens.length && score === 0) return null;
          return { record, score };
        })
        .filter(Boolean)
        .sort((a, b) => b.score - a.score || String(b.record.createdAt).localeCompare(String(a.record.createdAt)))
        .slice(0, safeLimit)
        .map(({ record }) => record);
    },

    async exportAll({ limit = 5_000 } = {}) {
      const safeLimit = Math.max(1, Math.min(5_000, Number(limit) || 5_000));
      const records = await readRecords(absolutePath);
      return records.slice(-safeLimit);
    },

    async delete(id, { ownerAuthorized = false } = {}) {
      if (ownerAuthorized !== true) throw new Error("Owner authorization is required to delete memory.");
      if (typeof id !== "string" || !id.trim()) throw new TypeError("Memory id is required.");
      if (!(await pathExists(absolutePath))) return false;

      const records = await readRecords(absolutePath);
      const filtered = records.filter((record) => record.id !== id);
      if (filtered.length === records.length) return false;

      await ensureDirectory();
      const temporary = `${absolutePath}.tmp-${randomUUID()}`;
      await writeFile(
        temporary,
        filtered.length ? `${filtered.map((record) => JSON.stringify(record)).join("\n")}\n` : "",
        { encoding: "utf8", mode: 0o600 },
      );
      await chmod(temporary, 0o600);
      await rename(temporary, absolutePath);
      return true;
    },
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
