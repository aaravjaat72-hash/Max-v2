import { randomUUID } from "node:crypto";
import { buildAgentAssignment } from "./agent-roster.mjs";

export class MaxAgentCoordinator {
  constructor({ orchestrator, maxChildAgents = 4, maxConcurrentTasks = 3 }) {
    if (!orchestrator || typeof orchestrator.execute !== "function") {
      throw new TypeError("Agent coordinator requires a task orchestrator.");
    }
    this.orchestrator = orchestrator;
    this.maxChildAgents = Math.max(1, Math.min(16, Number(maxChildAgents) || 4));
    this.maxConcurrentTasks = Math.max(1, Math.min(this.maxChildAgents, Number(maxConcurrentTasks) || 1));
  }

  async executeParallel(input) {
    if (!input || typeof input !== "object" || !Array.isArray(input.tasks)) {
      return { status: "invalid_plan", error: "Parallel plan must contain a tasks array." };
    }
    if (input.tasks.length < 1 || input.tasks.length > this.maxChildAgents) {
      return {
        status: "invalid_plan",
        error: "Parallel plan must contain between 1 and " + this.maxChildAgents + " child tasks.",
      };
    }

    const parentTaskId = typeof input.parentTaskId === "string" && input.parentTaskId.trim()
      ? input.parentTaskId.trim().slice(0, 128)
      : randomUUID();
    const results = new Array(input.tasks.length);
    let nextIndex = 0;

    const worker = async () => {
      while (true) {
        const index = nextIndex;
        nextIndex += 1;
        if (index >= input.tasks.length) return;

        const child = input.tasks[index];
        if (!child || typeof child !== "object" || Array.isArray(child)) {
          results[index] = {
            status: "invalid_task",
            error: "Child task at index " + index + " must be an object.",
          };
          continue;
        }

        let assignment;
        try {
          assignment = buildAgentAssignment({
            role: child.role,
            kind: child.kind ?? "general",
            effect: child.effect ?? "read_only",
            prompt: child.prompt
          });
        } catch (error) {
          results[index] = { status: "invalid_task", error: error.message };
          continue;
        }

        results[index] = await this.orchestrator.execute({
          ...child,
          kind: assignment.kind,
          effect: assignment.effect,
          taskId: typeof child.taskId === "string" && child.taskId.trim()
            ? child.taskId
            : randomUUID(),
          metadata: {
            ...(child.metadata && typeof child.metadata === "object" && !Array.isArray(child.metadata)
              ? child.metadata
              : {}),
            parentTaskId,
            childIndex: index,
            agentRole: assignment.role,
            requiredCapabilities: assignment.requiredCapabilities,
          },
        });
      }
    };

    await Promise.all(
      Array.from({ length: Math.min(this.maxConcurrentTasks, input.tasks.length) }, () => worker()),
    );

    const completed = results.filter((result) => result?.status === "completed").length;
    const failed = results.length - completed;
    return {
      status: failed === 0 ? "completed" : completed > 0 ? "partial" : "failed",
      parentTaskId,
      total: results.length,
      completed,
      failed,
      results,
    };
  }
}
