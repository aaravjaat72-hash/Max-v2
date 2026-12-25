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

    const maxConcurrent = Math.max(1, Math.min(32, this.config.runtime?.maxConcurrentTasks ?? 1));
    if (this.activeTasks >= maxConcurrent) {
      return { status: "busy", taskId: task.taskId, message: "MAX task capacity reached." };
    }

    const route = resolveModelRoute(task.kind, this.config.modelRouting);
    if (!route) {
      return {
        status: "route_not_configured",
        taskId: task.taskId,
        message: `No model route is configured for task kind: ${task.kind}. Set modelRouting.routes in config/max.json.`,
      };
    }

    const moduleConfig = this.config.modules?.[route.engine];
    const module = this.engines.get(route.engine);
    if (!module || moduleConfig?.enabled === false) {
      return {
        status: "module_not_configured",
        taskId: task.taskId,
        module: route.engine,
        message: `MAX module is disabled or unavailable: ${route.engine}.`,
      };
    }

    this.activeTasks += 1;
    const startedAt = Date.now();
    const timeoutMs = Math.max(1_000, Math.min(3_600_000, this.config.runtime?.taskTimeoutMs ?? 900_000));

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
        status: "module_error",
        taskId: task.taskId,
        module: route.engine,
        message: error?.message || "The selected MAX module failed.",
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
