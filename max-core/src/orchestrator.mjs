import { randomUUID } from "node:crypto";
import { normalizeTask, requiresApproval } from "./policy.mjs";
import { resolveModelRoute } from "./router.mjs";

export class MaxOrchestrator {
  constructor({ config, engines, approvals, audit }) {
    this.config = config;
    this.engines = engines;
    this.approvals = approvals;
    this.audit = audit ?? (async () => {});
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
          event: "approval_required",
          taskId: task.taskId,
          effect: task.effect,
          status: "blocked",
        });
        return {
          status: "approval_required",
          taskId: task.taskId,
          effect: task.effect,
          target: task.target,
          message: "This action needs an explicit owner approval.",
        };
      }
    }

    const maxConcurrent = this.config.runtime?.maxConcurrentTasks ?? 1;
    if (this.activeTasks >= maxConcurrent) {
      return { status: "busy", taskId: task.taskId, message: "MAX task capacity reached." };
    }

    const route = resolveModelRoute(task.kind, this.config.modelRouting);
    if (!route) {
      return {
        status: "route_not_configured",
        taskId: task.taskId,
        message: `No model route is configured for task kind: ${task.kind}`,
      };
    }

    const engine = this.engines.get(route.engine);
    if (!engine) {
      return {
        status: "engine_not_configured",
        taskId: task.taskId,
        engine: route.engine,
        message: `No bridge is configured for engine: ${route.engine}`,
      };
    }

    this.activeTasks += 1;
    const startedAt = Date.now();
    const timeoutMs = this.config.runtime?.taskTimeoutMs ?? 900_000;
    const safeToRetry = task.effect === "read_only";
    const configuredRetries = this.config.runtime?.maxRetries ?? 0;
    const maxRetries = safeToRetry ? Math.min(2, Math.max(0, configuredRetries)) : 0;

    try {
      const auditStarted = await this.#audit({
        event: "task_started",
        taskId: task.taskId,
        engine: route.engine,
        provider: route.provider,
        model: route.model,
        effect: task.effect,
        status: "started",
      });
      if (!auditStarted) {
        return {
          status: "audit_unavailable",
          taskId: task.taskId,
          message: "MAX could not write its audit record, so the task was not dispatched.",
        };
      }

      for (let attempt = 1; attempt <= maxRetries + 1; attempt += 1) {
        try {
          const result = await engine.execute(
            {
              ...task,
              prompt: task.prompt,
              metadata: {
                ...task.metadata,
                maxTaskId: task.taskId,
              },
            },
            route,
            { timeoutMs },
          );
          const durationMs = Date.now() - startedAt;
          const auditRecorded = await this.#audit({
            event: "task_completed",
            taskId: task.taskId,
            engine: route.engine,
            provider: route.provider,
            model: route.model,
            effect: task.effect,
            status: "completed",
            durationMs,
            attempt,
          });
          return {
            status: "completed",
            taskId: task.taskId,
            engine: route.engine,
            route: { provider: route.provider, model: route.model },
            durationMs,
            auditRecorded,
            result,
          };
        } catch (error) {
          if (!error?.retryable || attempt > maxRetries) throw error;
          const retryAuditRecorded = await this.#audit({
            event: "task_retry",
            taskId: task.taskId,
            engine: route.engine,
            provider: route.provider,
            model: route.model,
            effect: task.effect,
            status: "retrying",
            attempt,
          });
          if (!retryAuditRecorded) {
            throw new Error("Audit log unavailable; automatic retry cancelled.");
          }
        }
      }
    } catch (error) {
      const durationMs = Date.now() - startedAt;
      await this.#audit({
        event: "task_failed",
        taskId: task.taskId,
        engine: route.engine,
        provider: route.provider,
        model: route.model,
        effect: task.effect,
        status: "failed",
        durationMs,
      });
      return {
        status: "engine_error",
        taskId: task.taskId,
        engine: route.engine,
        message: error?.message || "The selected engine failed.",
      };
    } finally {
      this.activeTasks -= 1;
    }

    return { status: "engine_error", taskId: task.taskId };
  }

  async #audit(event) {
    try {
      await this.audit(event);
      return true;
    } catch {
      return false;
    }
  }
}
