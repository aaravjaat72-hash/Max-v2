import { randomUUID } from "node:crypto";
import { normalizeTask, requiresApproval } from "./policy.mjs";
import { resolveModelRoutes } from "./router.mjs";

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

    const maxConcurrent = Math.max(1, Math.min(32, this.config.runtime?.maxConcurrentTasks ?? 1));
    if (this.activeTasks >= maxConcurrent) {
      return { status: "busy", taskId: task.taskId, message: "MAX task capacity reached." };
    }

    const routes = resolveModelRoutes(task.kind, this.config.modelRouting);
    if (!routes.length) {
      return {
        status: "route_not_configured",
        taskId: task.taskId,
        message: `No model route is configured for task kind: ${task.kind}. Set modelRouting.routes in config/max.json.`,
      };
    }

    const configuredFallbacks = Number(this.config.modelRouting?.maxFallbackAttempts ?? 1);
    const maxAttempts = task.effect === "read_only"
      ? Math.min(routes.length, 1 + Math.max(0, Math.min(3, configuredFallbacks)))
      : 1;
    const attempts = routes.slice(0, maxAttempts);

    this.activeTasks += 1;
    const startedAt = Date.now();
    const timeoutMs = Math.max(1_000, Math.min(3_600_000, this.config.runtime?.taskTimeoutMs ?? 900_000));
    let lastError = null;
    let lastEngine = null;
    let lastRoute = null;
    let attemptsUsed = 0;

    try {
      const auditStarted = await this.#audit({
        event: "task_started",
        taskId: task.taskId,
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

      for (let index = 0; index < attempts.length; index += 1) {
        const route = attempts[index];
        const module = this.engines.get(route.engine);
        const moduleConfig = this.config.modules?.[route.engine];
        lastEngine = route.engine;
        lastRoute = route;

        if (!module || moduleConfig?.enabled === false) {
          lastError = new Error(`MAX module is disabled or unavailable: ${route.engine}.`);
          await this.#audit({
            event: "route_unavailable",
            taskId: task.taskId,
            engine: route.engine,
            provider: route.provider,
            model: route.model,
            effect: task.effect,
            status: "skipped",
            attempt: index + 1,
          });
          continue;
        }

        if (index > 0) {
          const fallbackAudited = await this.#audit({
            event: "model_route_fallback",
            taskId: task.taskId,
            engine: route.engine,
            provider: route.provider,
            model: route.model,
            effect: task.effect,
            status: "retrying",
            attempt: index + 1,
          });
          if (!fallbackAudited) {
            return {
              status: "audit_unavailable",
              taskId: task.taskId,
              message: "MAX could not record the fallback decision; the fallback was cancelled.",
            };
          }
        }

        attemptsUsed += 1;
        try {
          const result = await module.execute(
            {
              ...task,
              metadata: { ...task.metadata, maxTaskId: task.taskId },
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
            attempt: index + 1,
          });

          return {
            status: "completed",
            taskId: task.taskId,
            engine: route.engine,
            route: { provider: route.provider, model: route.model },
            durationMs,
            attempt: index + 1,
            auditRecorded,
            result,
          };
        } catch (error) {
          lastError = error;
          await this.#audit({
            event: "task_attempt_failed",
            taskId: task.taskId,
            engine: route.engine,
            provider: route.provider,
            model: route.model,
            effect: task.effect,
            status: "failed",
            attempt: index + 1,
          });
          const canFallback = task.effect === "read_only" && error?.retryable === true;
          if (!canFallback) break;
        }
      }

      const durationMs = Date.now() - startedAt;
      await this.#audit({
        event: "task_failed",
        taskId: task.taskId,
        engine: lastEngine,
        provider: lastRoute?.provider,
        model: lastRoute?.model,
        effect: task.effect,
        status: "failed",
        durationMs,
        attempt: attemptsUsed,
      });
      return {
        status: "module_error",
        taskId: task.taskId,
        module: lastEngine,
        attempts: attemptsUsed,
        message: lastError?.message || "No enabled local module could run the selected route.",
      };
    } finally {
      this.activeTasks -= 1;
    }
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
