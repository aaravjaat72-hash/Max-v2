import { randomUUID } from "node:crypto";
import { getSupportedEffects, requiresApproval } from "./policy.mjs";

const SUPPORTED_EFFECTS = new Set(getSupportedEffects());
const TOOL_ID = /^[a-z][a-z0-9._-]{1,95}$/i;

function normalizeSchema(schema) {
  const value = schema ?? { type: "object", properties: {}, additionalProperties: false };
  if (!value || typeof value !== "object" || Array.isArray(value) || value.type !== "object") {
    throw new TypeError("Tool parameters must be a JSON object schema.");
  }
  const encoded = JSON.stringify(value);
  if (Buffer.byteLength(encoded, "utf8") > 16_384) throw new RangeError("Tool schema exceeds 16 KiB.");
  return JSON.parse(encoded);
}

export class MaxToolRegistry {
  #tools = new Map();

  constructor({ approvals, audit = async () => {}, maxConcurrent = 4, defaultTimeoutMs = 30_000 } = {}) {
    this.approvals = approvals;
    this.audit = audit;
    this.maxConcurrent = Math.max(1, Math.min(32, Number(maxConcurrent) || 4));
    this.defaultTimeoutMs = Math.max(250, Math.min(300_000, Number(defaultTimeoutMs) || 30_000));
    this.active = 0;
  }

  register({ id, description, effect = "read_only", parameters, validate, handler, timeoutMs } = {}) {
    if (typeof id !== "string" || !TOOL_ID.test(id)) throw new TypeError("Tool id must be a safe namespaced identifier.");
    if (this.#tools.has(id)) throw new Error("Tool is already registered: " + id + ".");
    if (typeof description !== "string" || !description.trim() || description.length > 500) throw new TypeError("Tool description must contain 1 to 500 characters.");
    if (!SUPPORTED_EFFECTS.has(effect)) throw new TypeError("Unsupported tool effect: " + effect + ".");
    if (typeof handler !== "function") throw new TypeError("Tool handler must be a function.");
    if (validate !== undefined && typeof validate !== "function") throw new TypeError("Tool validator must be a function.");
    const schema = normalizeSchema(parameters);
    const safeTimeout = Math.max(250, Math.min(300_000, Number(timeoutMs) || this.defaultTimeoutMs));
    this.#tools.set(id, Object.freeze({
      id, description: description.trim(), effect, parameters: schema, validate, handler, timeoutMs: safeTimeout
    }));
    return { id, description: description.trim(), effect, parameters: schema, timeoutMs: safeTimeout };
  }

  list() {
    return [...this.#tools.values()].map(({ id, description, effect, parameters, timeoutMs }) =>
      ({ id, description, effect, parameters, timeoutMs }));
  }

  toOpenAITools() {
    return [...this.#tools.values()].map((tool) => ({
      type: "function",
      function: {
        name: tool.id,
        description: tool.description,
        parameters: tool.parameters,
        strict: false
      }
    }));
  }

  async invoke(id, input = {}, context = {}) {
    const tool = this.#tools.get(id);
    if (!tool) throw new Error("Unknown MAX tool: " + id + ".");
    if (this.active >= this.maxConcurrent) {
      const error = new Error("MAX tool capacity is busy.");
      error.code = "TOOL_CAPACITY";
      throw error;
    }
    const taskId = typeof context.taskId === "string" && context.taskId.trim() ? context.taskId : randomUUID();
    const target = typeof context.target === "string" ? context.target : "";
    if (tool.validate && await tool.validate(input) !== true) throw new TypeError("Tool input validation failed for " + id + ".");
    if (requiresApproval(tool.effect)) {
      const approved = this.approvals?.consume(context.approvalId, { taskId, effect: tool.effect, target }) ?? false;
      if (!approved) {
        const error = new Error("This tool action requires an explicit owner approval.");
        error.code = "APPROVAL_REQUIRED";
        error.approvalRequired = true;
        throw error;
      }
    }
    this.active += 1;
    const controller = new AbortController();
    let timer;
    try {
      await this.audit({ event: "tool_started", taskId, toolId: id, effect: tool.effect, status: "started" });
      const timeout = new Promise((_, reject) => {
        timer = setTimeout(() => {
          controller.abort(new Error("MAX tool timed out."));
          reject(new Error("MAX tool timed out after " + tool.timeoutMs + " ms."));
        }, tool.timeoutMs);
        timer.unref?.();
      });
      const result = await Promise.race([
        Promise.resolve().then(() => tool.handler(input, {
          signal: controller.signal, taskId, target, timeoutMs: tool.timeoutMs
        })),
        timeout
      ]);
      await this.audit({ event: "tool_completed", taskId, toolId: id, effect: tool.effect, status: "completed" });
      return { toolId: id, taskId, result };
    } catch (error) {
      try { await this.audit({ event: "tool_failed", taskId, toolId: id, effect: tool.effect, status: "failed" }); } catch {}
      throw error;
    } finally {
      clearTimeout(timer);
      this.active = Math.max(0, this.active - 1);
    }
  }
}
