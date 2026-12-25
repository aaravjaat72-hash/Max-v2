import { randomUUID } from "node:crypto";
import { normalizeTask, requiresApproval } from "./policy.mjs";
import { resolveModelRoutes } from "./router.mjs";
import { runAgentLoop } from "./agent-runtime.mjs";

export class MaxOrchestrator {
  constructor({ config, approvals, audit, memory = null, toolRegistry }) {
    if (!config || typeof config !== "object") throw new TypeError("MAX orchestrator requires validated configuration.");
    if (!toolRegistry || typeof toolRegistry.invoke !== "function") throw new TypeError("MAX orchestrator requires the canonical tool registry.");
    this.config = config;
    this.approvals = approvals;
    this.audit = audit ?? (async () => {});
    this.memory = memory;
    this.toolRegistry = toolRegistry;
    this.activeTasks = 0;
  }

  async execute(input) {
    let task;
    try {
      task = normalizeTask(input);
    } catch (error) {
      return { status: "invalid_task", error: error.message };
    }
    task.taskId ||= randomUUID();

    if (requiresApproval(task.effect)) {
      const approved = this.approvals?.consume(task.approvalId, task) ?? false;
      if (!approved) {
        await this.#audit({
          event: "approval_required", taskId: task.taskId, effect: task.effect, status: "blocked"
        });
        return {
          status: "approval_required", taskId: task.taskId, effect: task.effect,
          target: task.target, message: "This action needs an explicit owner approval."
        };
      }
    }

    const maxConcurrent = Math.max(1, Math.min(32, Number(this.config.runtime?.maxConcurrentTasks) || 1));
    if (this.activeTasks >= maxConcurrent) {
      return { status: "busy", taskId: task.taskId, message: "MAX task capacity reached." };
    }

    const routes = resolveModelRoutes(task.kind, this.config.modelRouting, task.metadata?.modelRoute);
    if (!routes.length) {
      return {
        status: "route_not_configured", taskId: task.taskId,
        message: "No provider/model route is configured for task kind " + task.kind + ". Add one in config/max.json."
      };
    }

    const maxFallbacks = task.effect === "read_only"
      ? Math.min(routes.length, 1 + Math.max(0, Math.min(3, Number(this.config.modelRouting?.maxFallbackAttempts ?? 1))))
      : 1;
    this.activeTasks += 1;
    const startedAt = Date.now();
    let lastError;
    let attempts = 0;
    try {
      if (!await this.#audit({
        event: "task_started", taskId: task.taskId, effect: task.effect, status: "started"
      })) {
        return {
          status: "audit_unavailable", taskId: task.taskId,
          message: "MAX could not write its audit record, so the task was not dispatched."
        };
      }

      for (const route of routes.slice(0, maxFallbacks)) {
        attempts += 1;
        if (attempts > 1 && !await this.#audit({
          event: "model_route_fallback", taskId: task.taskId, provider: route.provider,
          model: route.model, effect: task.effect, status: "retrying", attempt: attempts
        })) {
          return {
            status: "audit_unavailable", taskId: task.taskId,
            message: "MAX could not record its provider fallback decision; the fallback was cancelled."
          };
        }
        try {
          const result = await runAgentLoop({
            task, route, config: this.config, toolRegistry: this.toolRegistry,
            memory: this.memory,
            audit: (event) => this.#audit(event)
          });
          const durationMs = Date.now() - startedAt;
          const auditRecorded = await this.#audit({
            event: "task_completed", taskId: task.taskId, provider: route.provider,
            model: route.model, effect: task.effect, durationMs, attempt: attempts, status: "completed"
          });
          return {
            status: "completed", taskId: task.taskId,
            route: { provider: route.provider, model: route.model },
            output: result.output, durationMs, attempt: attempts,
            auditRecorded, usage: result.usage, turns: result.turns,
            toolCalls: result.toolCalls, toolResults: result.toolResults
          };
        } catch (error) {
          lastError = error;
          await this.#audit({
            event: "task_attempt_failed", taskId: task.taskId,
            provider: route.provider, model: route.model,
            effect: task.effect, status: "failed", attempt: attempts
          });
          if (task.effect !== "read_only" || error?.retryable !== true) break;
        }
      }

      const durationMs = Date.now() - startedAt;
      await this.#audit({
        event: "task_failed", taskId: task.taskId,
        effect: task.effect, durationMs, attempt: attempts, status: "failed"
      });
      return {
        status: "module_error", taskId: task.taskId,
        attempts, message: lastError?.message ?? "No configured provider could complete the task."
      };
    } finally {
      this.activeTasks = Math.max(0, this.activeTasks - 1);
    }
  }

  async #audit(event) {
    try { await this.audit(event); return true; }
    catch { return false; }
  }
}
