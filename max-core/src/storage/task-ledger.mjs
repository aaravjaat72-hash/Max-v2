import { randomUUID } from "node:crypto";
import { appendFile, chmod, mkdir, readFile } from "node:fs/promises";
import path from "node:path";
import { requiresApproval } from "../security/policy.mjs";

const STATUSES = new Set([
  "queued", "running", "paused", "approval_required", "completed", "partial", "failed", "cancelled"
]);
const TRANSITIONS = Object.freeze({
  queued: new Set(["running", "paused", "cancelled"]),
  running: new Set(["completed", "partial", "failed", "paused", "approval_required", "cancelled"]),
  paused: new Set(["queued", "cancelled"]),
  approval_required: new Set(["queued", "cancelled"]),
  failed: new Set(["queued", "cancelled"]),
  completed: new Set(),
  cancelled: new Set()
});
const SECRET_PATTERN = /(?:api[_-]?key|access[_-]?token|refresh[_-]?token|client[_-]?secret|password|auth[_-]?token)\s*[:=]\s*[^\s,;]{8,}|\bsk-[A-Za-z0-9_-]{20,}\b|\bgh[pousr]_[A-Za-z0-9]{20,}\b|\bxox[baprs]-[A-Za-z0-9-]{20,}\b/i;

function safeText(value, max = 2_000) {
  const text = String(value ?? "").trim();
  if (SECRET_PATTERN.test(text)) throw new Error("Credential-like task content cannot be persisted.");
  return text.slice(0, max);
}

function safeTaskMetadata(value) {
  if (!value || typeof value !== "object" || Array.isArray(value)) return {};
  const result = {};
  for (const key of ["project", "sessionId", "memoryScope", "planId", "planStepId", "parentTaskId", "agentRole"]) {
    if (typeof value[key] === "string") result[key] = safeText(value[key], 256);
  }
  if (Number.isInteger(value.childIndex)) result.childIndex = Math.max(0, Math.min(1000, value.childIndex));
  if (Array.isArray(value.requiredCapabilities)) {
    result.requiredCapabilities = value.requiredCapabilities.filter((item) => typeof item === "string").slice(0, 20).map((item) => safeText(item, 96));
  }
  if (value.modelRoute && typeof value.modelRoute === "object" && !Array.isArray(value.modelRoute)) {
    const route = {};
    for (const key of ["provider", "model", "baseUrl", "apiKeyEnv"]) {
      if (typeof value.modelRoute[key] === "string") route[key] = safeText(value.modelRoute[key], 500);
    }
    if (route.provider && route.model) result.modelRoute = route;
  }
  return result;
}

export class TaskLedger {
  constructor({ filePath, now = () => new Date().toISOString(), maxEntries = 5_000 } = {}) {
    if (typeof filePath !== "string" || !filePath.trim()) throw new TypeError("Task ledger filePath is required.");
    this.filePath = path.resolve(filePath);
    this.now = now;
    this.maxEntries = Math.max(100, Math.min(50_000, Number(maxEntries) || 5_000));
    this.records = new Map();
    this.loaded = false;
    this.writeQueue = Promise.resolve();
  }

  async load() {
    if (this.loaded) return;
    await mkdir(path.dirname(this.filePath), { recursive: true, mode: 0o700 });
    let raw = "";
    try {
      raw = await readFile(this.filePath, "utf8");
    } catch (error) {
      if (error.code !== "ENOENT") throw error;
    }
    let lineNumber = 0;
    for (const line of raw.split(/\r?\n/)) {
      lineNumber += 1;
      if (!line.trim()) continue;
      let record;
      try { record = JSON.parse(line); }
      catch { throw new Error("Task ledger has invalid JSON at line " + lineNumber + "."); }
      if (typeof record.taskId !== "string" || !STATUSES.has(record.status)) {
        throw new Error("Task ledger has an invalid record at line " + lineNumber + ".");
      }
      this.records.set(record.taskId, record);
    }
    this.loaded = true;
    this.#trimMemory();
  }

  async create(task) {
    await this.load();
    if (!task || typeof task !== "object" || Array.isArray(task)) throw new TypeError("Task must be an object.");
    const taskId = typeof task.taskId === "string" && task.taskId.trim() ? task.taskId.trim() : randomUUID();
    if (this.records.has(taskId)) return this.records.get(taskId);
    const record = {
      taskId,
      kind: safeText(task.kind ?? "general", 64),
      effect: safeText(task.effect ?? "read_only", 64),
      prompt: safeText(task.prompt, 8_000),
      target: safeText(task.target ?? "", 512),
      metadata: safeTaskMetadata(task.metadata),
      approvalRequired: requiresApproval(String(task.effect ?? "read_only")),
      status: "queued",
      createdAt: this.now(),
      updatedAt: this.now(),
      attempts: 0
    };
    await this.#save(record);
    return record;
  }

  async transition(taskId, nextStatus, patch = {}, { ownerAuthorized = false } = {}) {
    await this.load();
    if (!STATUSES.has(nextStatus)) throw new TypeError("Unsupported task status.");
    const current = this.records.get(taskId);
    if (!current) throw new Error("Task was not found in the MAX ledger.");
    if (!TRANSITIONS[current.status]?.has(nextStatus)) {
      throw new Error("Invalid task transition: " + current.status + " -> " + nextStatus + ".");
    }
    if (current.status === "failed" && nextStatus === "queued" && ownerAuthorized !== true) {
      throw new Error("Owner authorization is required to retry a failed task.");
    }
    const record = {
      ...current,
      status: nextStatus,
      updatedAt: this.now(),
      attempts: current.attempts + (nextStatus === "running" ? 1 : 0)
    };
    if (patch.approvalId !== undefined) record.approvalId = safeText(patch.approvalId, 128);
    if (patch.error !== undefined) record.error = safeText(patch.error, 1_000);
    if (patch.resultSummary !== undefined) record.resultSummary = safeText(patch.resultSummary, 1_000);
    await this.#save(record);
    return record;
  }

  async resume(taskId, { approvalId, ownerAuthorized = false } = {}) {
    await this.load();
    const current = this.records.get(taskId);
    if (!current) throw new Error("Task was not found in the MAX ledger.");
    if (!["queued", "paused", "approval_required", "failed"].includes(current.status)) {
      throw new Error("Only paused, approval-required or failed tasks can be resumed.");
    }
    if (current.status === "failed" && ownerAuthorized !== true) {
      throw new Error("Owner authorization is required to retry a failed task.");
    }
    if (current.approvalRequired && !approvalId) {
      throw new Error("This task requires a fresh owner approval receipt before resuming.");
    }
    const next = {
      ...current,
      status: "queued",
      approvalId: approvalId ? safeText(approvalId, 128) : undefined,
      error: undefined,
      updatedAt: this.now()
    };
    await this.#save(next);
    return next;
  }

  async get(taskId) {
    await this.load();
    return this.records.get(taskId) ?? null;
  }

  async list({ status, limit = 100 } = {}) {
    await this.load();
    const max = Math.max(1, Math.min(500, Number(limit) || 100));
    return [...this.records.values()]
      .filter((record) => !status || record.status === status)
      .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
      .slice(0, max);
  }

  async recoverable() {
    await this.load();
    return [...this.records.values()]
      .filter((record) => ["queued", "paused", "approval_required"].includes(record.status))
      .sort((a, b) => a.createdAt.localeCompare(b.createdAt));
  }

  async #save(record) {
    this.writeQueue = this.writeQueue.then(async () => {
      await mkdir(path.dirname(this.filePath), { recursive: true, mode: 0o700 });
      await appendFile(this.filePath, JSON.stringify(record) + "\n", { encoding: "utf8", mode: 0o600 });
      try { await chmod(this.filePath, 0o600); } catch {}
      this.records.set(record.taskId, record);
      this.#trimMemory();
    });
    await this.writeQueue;
  }

  #trimMemory() {
    if (this.records.size <= this.maxEntries) return;
    const ordered = [...this.records.values()].sort((a, b) => a.updatedAt.localeCompare(b.updatedAt));
    for (const entry of ordered.slice(0, this.records.size - this.maxEntries)) {
      if (["running", "queued", "paused", "approval_required"].includes(entry.status)) continue;
      this.records.delete(entry.taskId);
    }
  }
}
