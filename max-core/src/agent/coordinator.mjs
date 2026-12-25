import { randomUUID } from "node:crypto";
import { buildAgentAssignment } from "./roster.mjs";

export class MaxAgentCoordinator {
  constructor({ orchestrator, maxChildAgents = 4, maxConcurrentTasks = 3 } = {}) {
    if (!orchestrator || typeof orchestrator.execute !== "function") {
      throw new TypeError("MAX coordinator requires an orchestrator.");
    }
    this.orchestrator = orchestrator;
    this.maxChildAgents = Math.max(1, Math.min(16, Number(maxChildAgents) || 4));
    this.maxConcurrentTasks = Math.max(1, Math.min(16, Number(maxConcurrentTasks) || 3));
    this.active = 0;
  }

  async executeParallel(input) {
    const tasks = Array.isArray(input?.tasks) ? input.tasks : [];
    if (!tasks.length || tasks.length > this.maxChildAgents * 4) {
      return { status: "invalid_plan", total: tasks.length, completed: 0, failed: tasks.length, results: [] };
    }

    const results = new Array(tasks.length);
    let cursor = 0;
    const workers = Array.from({ length: Math.min(this.maxConcurrentTasks, tasks.length) }, async () => {
      while (cursor < tasks.length) {
        const index = cursor++;
        const raw = tasks[index];
        if (!raw || typeof raw !== "object" || typeof raw.prompt !== "string" || !raw.prompt.trim()) {
          results[index] = { status: "invalid_task", index };
          continue;
        }
        try {
          const kind = raw.kind ?? "general";
          const effect = raw.effect ?? "read_only";
          const assignment = buildAgentAssignment({
            role: raw.role,
            kind,
            effect,
            prompt: raw.prompt
          });
          const result = await this.orchestrator.execute({
            taskId: raw.taskId ?? randomUUID(),
            kind,
            effect,
            prompt: assignment.prompt,
            target: raw.target ?? "",
            metadata: { ...(raw.metadata ?? {}), childIndex: index, agentRole: assignment.role }
          });
          results[index] = { ...result, index, role: assignment.role };
        } catch (error) {
          results[index] = { status: "invalid_task", index, error: error.message };
        }
      }
    });
    await Promise.all(workers);
    const completed = results.filter((entry) => entry?.status === "completed").length;
    const failed = results.length - completed;
    return {
      status: failed === 0 ? "completed" : completed === 0 ? "failed" : "partial",
      total: tasks.length, completed, failed, results
    };
  }
}
