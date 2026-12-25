import { randomUUID } from "node:crypto";
import { mkdir, readFile, rename, writeFile, chmod } from "node:fs/promises";
import path from "node:path";

const KINDS = new Set(["general", "reasoning", "coding", "research", "vision", "voice", "automation"]);
const FIELD_LIMITS = Object.freeze([
  { min: 0, max: 59, name: "minute" },
  { min: 0, max: 23, name: "hour" },
  { min: 1, max: 31, name: "day of month" },
  { min: 1, max: 12, name: "month" },
  { min: 0, max: 7, name: "day of week" }
]);
const WEEKDAYS = Object.freeze({ Sun: 0, Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6 });

function parseCronField(source, { min, max, name }) {
  if (!source || source.length > 100) throw new TypeError("Invalid cron " + name + " field.");
  const values = new Set();
  for (const item of source.split(",")) {
    if (!item) throw new TypeError("Invalid cron " + name + " list.");
    const [base, stepText, extra] = item.split("/");
    if (extra !== undefined) throw new TypeError("Invalid cron step for " + name + ".");
    let step = 1;
    if (stepText !== undefined) {
      if (!/^\d+$/.test(stepText)) throw new TypeError("Invalid cron step for " + name + ".");
      step = Number(stepText);
      if (step < 1 || step > max - min + 1) throw new TypeError("Cron step is out of range for " + name + ".");
    }
    let start;
    let end;
    if (base === "*") {
      start = min;
      end = max;
    } else if (/^\d+$/.test(base)) {
      start = Number(base);
      end = stepText === undefined ? start : max;
    } else {
      const range = base.match(/^(\d+)-(\d+)$/);
      if (!range) throw new TypeError("Invalid cron " + name + " value: " + item + ".");
      start = Number(range[1]);
      end = Number(range[2]);
    }
    if (start < min || end > max || start > end) {
      throw new TypeError("Cron " + name + " values must be between " + min + " and " + max + ".");
    }
    for (let value = start; value <= end; value += step) {
      values.add(name === "day of week" && value === 7 ? 0 : value);
    }
  }
  return { values, wildcard: source === "*" || source.startsWith("*/") };
}

export function parseCronExpression(expression) {
  if (typeof expression !== "string" || expression.trim().length > 100) {
    throw new TypeError("Cron must be a five-field expression.");
  }
  const parts = expression.trim().split(/\s+/);
  if (parts.length !== 5) throw new TypeError("Cron must contain exactly five fields: minute hour day month weekday.");
  return parts.map((part, index) => parseCronField(part, FIELD_LIMITS[index]));
}

function dateParts(date, timeZone) {
  let formatter;
  try {
    formatter = new Intl.DateTimeFormat("en-US", {
      timeZone,
      minute: "2-digit",
      hour: "2-digit",
      day: "2-digit",
      month: "2-digit",
      weekday: "short",
      hourCycle: "h23"
    });
  } catch {
    throw new TypeError("Invalid IANA time zone: " + timeZone + ".");
  }
  const output = Object.fromEntries(formatter.formatToParts(date).map((part) => [part.type, part.value]));
  return {
    minute: Number(output.minute),
    hour: Number(output.hour),
    day: Number(output.day),
    month: Number(output.month),
    weekday: WEEKDAYS[output.weekday]
  };
}

export function cronMatches(expression, date = new Date(), timeZone = "UTC") {
  if (!(date instanceof Date) || !Number.isFinite(date.getTime())) throw new TypeError("A valid date is required.");
  const fields = Array.isArray(expression) ? expression : parseCronExpression(expression);
  if (!Array.isArray(fields) || fields.length !== 5) throw new TypeError("Invalid parsed cron expression.");
  const parts = dateParts(date, timeZone);
  const [minute, hour, day, month, weekday] = fields;
  if (!minute.values.has(parts.minute) || !hour.values.has(parts.hour) || !month.values.has(parts.month)) return false;
  const dayMatches = day.values.has(parts.day);
  const weekdayMatches = weekday.values.has(parts.weekday);
  if (day.wildcard && weekday.wildcard) return true;
  if (day.wildcard) return weekdayMatches;
  if (weekday.wildcard) return dayMatches;
  return dayMatches || weekdayMatches;
}

function minuteKey(date, timeZone) {
  const parts = dateParts(date, timeZone);
  return [
    parts.month.toString().padStart(2, "0"),
    parts.day.toString().padStart(2, "0"),
    parts.hour.toString().padStart(2, "0"),
    parts.minute.toString().padStart(2, "0")
  ].join("-");
}

function assertSafePrompt(prompt) {
  if (typeof prompt !== "string" || !prompt.trim() || prompt.length > 5000) {
    throw new TypeError("Scheduled prompt must contain 1 to 5000 characters.");
  }
  if (/(?:api[_-]?key|access[_-]?token|client[_-]?secret|password)\s*[:=]\s*\S+/i.test(prompt)) {
    throw new Error("Scheduled prompts cannot contain credential-like values.");
  }
  return prompt.trim();
}

function normalizeSchedule(input, defaults = {}) {
  if (!input || typeof input !== "object" || Array.isArray(input)) throw new TypeError("Schedule must be an object.");
  const name = typeof input.name === "string" ? input.name.trim() : "";
  if (!name || name.length > 80) throw new TypeError("Schedule name must contain 1 to 80 characters.");
  const cron = typeof input.cron === "string" ? input.cron.trim() : "";
  const parsedCron = parseCronExpression(cron);
  const timezone = String(input.timezone ?? defaults.timezone ?? "UTC").trim();
  dateParts(new Date(), timezone);
  const kind = String(input.kind ?? "general").trim().toLowerCase();
  if (!KINDS.has(kind)) throw new TypeError("Unsupported scheduled task kind.");
  const prompt = assertSafePrompt(input.prompt);
  if (input.effect !== undefined && input.effect !== "read_only") {
    throw new Error("Scheduled tasks currently support read_only actions only.");
  }
  let modelRoute;
  if (input.modelRoute !== undefined && input.modelRoute !== null) {
    const provider = String(input.modelRoute.provider ?? "").trim().toLowerCase();
    const model = String(input.modelRoute.model ?? "").trim();
    if (!/^[a-z][a-z0-9_-]{1,39}$/.test(provider) || !model || model.length > 200) {
      throw new TypeError("Scheduled modelRoute needs a valid provider and model.");
    }
    modelRoute = { provider, model };
    if (input.modelRoute.baseUrl !== undefined) {
      const baseUrl = String(input.modelRoute.baseUrl).trim();
      if (!/^https?:\/\/[^\s]{1,500}$/i.test(baseUrl)) throw new TypeError("Scheduled model base URL must be HTTP or HTTPS.");
      modelRoute.baseUrl = baseUrl;
    }
    if (input.modelRoute.apiKeyEnv !== undefined) {
      const apiKeyEnv = String(input.modelRoute.apiKeyEnv).trim();
      if (!/^MAX_[A-Z0-9_]{1,80}$/.test(apiKeyEnv)) throw new TypeError("Invalid scheduled model credential environment variable name.");
      modelRoute.apiKeyEnv = apiKeyEnv;
    }
  }
  return { name, cron, timezone, kind, effect: "read_only", prompt, modelRoute, parsedCron };
}

export class MaxScheduler {
  constructor({ filePath, orchestrator, audit = async () => {}, timezone = "UTC", intervalMs = 10_000, now = () => new Date() } = {}) {
    if (!filePath) throw new TypeError("MAX scheduler requires a persistent file path.");
    if (!orchestrator || typeof orchestrator.execute !== "function") throw new TypeError("MAX scheduler requires the canonical orchestrator.");
    dateParts(new Date(), timezone);
    this.filePath = filePath;
    this.orchestrator = orchestrator;
    this.audit = audit;
    this.timezone = timezone;
    this.intervalMs = Math.max(1000, Math.min(60_000, Number(intervalMs) || 10_000));
    this.now = now;
    this.schedules = new Map();
    this.timer = null;
    this.tickPromise = null;
    this.writeQueue = Promise.resolve();
  }

  async load() {
    let raw;
    try { raw = await readFile(this.filePath, "utf8"); }
    catch (error) {
      if (error.code === "ENOENT") return [];
      throw error;
    }
    let data;
    try { data = JSON.parse(raw); }
    catch { throw new Error("MAX schedule store contains invalid JSON."); }
    if (!data || data.version !== 1 || !Array.isArray(data.schedules)) {
      throw new Error("MAX schedule store has an unsupported format.");
    }
    const loaded = [];
    for (const item of data.schedules.slice(0, 1000)) {
      try {
        const normalized = normalizeSchedule(item, { timezone: this.timezone });
        if (typeof item.id !== "string" || !item.id || this.schedules.has(item.id)) continue;
        const record = {
          id: item.id,
          ...normalized,
          enabled: item.enabled === true,
          createdAt: typeof item.createdAt === "string" ? item.createdAt : new Date(0).toISOString(),
          updatedAt: typeof item.updatedAt === "string" ? item.updatedAt : new Date(0).toISOString(),
          lastRunAt: typeof item.lastRunAt === "string" ? item.lastRunAt : null,
          lastRunKey: typeof item.lastRunKey === "string" ? item.lastRunKey : null,
          lastStatus: typeof item.lastStatus === "string" ? item.lastStatus : null,
          lastOutput: typeof item.lastOutput === "string" ? item.lastOutput.slice(0, 2000) : "",
          lastError: typeof item.lastError === "string" ? item.lastError.slice(0, 1000) : ""
        };
        this.schedules.set(item.id, record);
        loaded.push(this.#publicRecord(record));
      } catch {
        // Invalid or outdated entries are ignored rather than executed.
      }
    }
    return loaded;
  }

  list() {
    return [...this.schedules.values()]
      .sort((a, b) => a.createdAt.localeCompare(b.createdAt))
      .map((record) => this.#publicRecord(record));
  }

  async create(input) {
    const normalized = normalizeSchedule(input, { timezone: this.timezone });
    if (this.schedules.size >= 1000) throw new Error("MAX schedule limit reached.");
    const now = this.now().toISOString();
    const record = {
      id: randomUUID(),
      ...normalized,
      enabled: true,
      createdAt: now,
      updatedAt: now,
      lastRunAt: null,
      lastRunKey: null,
      lastStatus: null,
      lastOutput: "",
      lastError: ""
    };
    this.schedules.set(record.id, record);
    await this.#persist();
    await this.#audit({ event: "schedule_created", scheduleId: record.id, status: "enabled" });
    return this.#publicRecord(record);
  }

  async pause(id) {
    const record = this.#get(id);
    record.enabled = false;
    record.updatedAt = this.now().toISOString();
    await this.#persist();
    await this.#audit({ event: "schedule_paused", scheduleId: id, status: "paused" });
    return this.#publicRecord(record);
  }

  async resume(id) {
    const record = this.#get(id);
    record.enabled = true;
    record.updatedAt = this.now().toISOString();
    await this.#persist();
    await this.#audit({ event: "schedule_resumed", scheduleId: id, status: "enabled" });
    return this.#publicRecord(record);
  }

  async delete(id) {
    if (!this.schedules.has(id)) return false;
    this.schedules.delete(id);
    await this.#persist();
    await this.#audit({ event: "schedule_deleted", scheduleId: id, status: "deleted" });
    return true;
  }

  async tick(date = this.now()) {
    if (this.tickPromise) return this.tickPromise;
    this.tickPromise = this.#runDue(date).finally(() => { this.tickPromise = null; });
    return this.tickPromise;
  }

  start() {
    if (this.timer) return;
    this.timer = setInterval(() => {
      this.tick().catch((error) => this.#audit({ event: "scheduler_tick_failed", status: "failed", message: error.message }));
    }, this.intervalMs);
    this.timer.unref?.();
    this.tick().catch((error) => this.#audit({ event: "scheduler_tick_failed", status: "failed", message: error.message }));
  }

  stop() {
    if (this.timer) clearInterval(this.timer);
    this.timer = null;
  }

  async #runDue(date) {
    if (!(date instanceof Date) || !Number.isFinite(date.getTime())) throw new TypeError("Scheduler tick needs a valid date.");
    const results = [];
    for (const record of this.schedules.values()) {
      if (!record.enabled || !cronMatches(record.parsedCron, date, record.timezone)) continue;
      const key = minuteKey(date, record.timezone);
      if (record.lastRunKey === key) continue;
      record.lastRunKey = key;
      record.lastRunAt = date.toISOString();
      record.lastStatus = "running";
      record.lastError = "";
      record.updatedAt = date.toISOString();
      await this.#persist();
      try {
        const task = {
          kind: record.kind,
          effect: "read_only",
          prompt: record.prompt,
          metadata: record.modelRoute ? { modelRoute: record.modelRoute, scheduled: true, scheduleId: record.id } : { scheduled: true, scheduleId: record.id }
        };
        const result = await this.orchestrator.execute(task);
        record.lastStatus = String(result?.status ?? "unknown");
        record.lastOutput = String(result?.output ?? result?.message ?? result?.error ?? "").slice(0, 2000);
        record.lastError = record.lastStatus === "completed" ? "" : record.lastOutput.slice(0, 1000);
        results.push({ id: record.id, status: record.lastStatus });
        await this.#audit({ event: "scheduled_task_finished", scheduleId: record.id, status: record.lastStatus });
      } catch (error) {
        record.lastStatus = "failed";
        record.lastError = String(error.message ?? error).slice(0, 1000);
        results.push({ id: record.id, status: "failed", error: record.lastError });
        await this.#audit({ event: "scheduled_task_failed", scheduleId: record.id, status: "failed" });
      }
      record.updatedAt = this.now().toISOString();
      await this.#persist();
    }
    return results;
  }

  #get(id) {
    const record = this.schedules.get(String(id));
    if (!record) throw new Error("Scheduled task was not found.");
    return record;
  }

  #publicRecord(record) {
    const { parsedCron, ...safe } = record;
    return { ...safe, modelRoute: safe.modelRoute ? { ...safe.modelRoute } : null };
  }

  async #persist() {
    const operation = async () => {
      const snapshot = JSON.stringify({ version: 1, schedules: this.list() }, null, 2) + "\n";
      await mkdir(path.dirname(this.filePath), { recursive: true, mode: 0o700 });
      const temporary = this.filePath + "." + process.pid + ".tmp";
      await writeFile(temporary, snapshot, { encoding: "utf8", mode: 0o600 });
      try { await chmod(temporary, 0o600); } catch {}
      await rename(temporary, this.filePath);
    };
    this.writeQueue = this.writeQueue.then(operation, operation);
    await this.writeQueue;
  }

  async #audit(event) {
    try { await this.audit(event); } catch {}
  }
}
