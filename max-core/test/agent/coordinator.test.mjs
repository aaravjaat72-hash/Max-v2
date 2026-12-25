import test from "node:test";
import assert from "node:assert/strict";
import { MaxAgentCoordinator } from "../../src/agent/coordinator.mjs";

test("coordinator runs child tasks with bounded concurrency and keeps input order", async () => {
  let active = 0;
  let peak = 0;
  const orchestrator = {
    async execute(task) {
      active += 1;
      peak = Math.max(peak, active);
      await new Promise((resolve) => setTimeout(resolve, task.metadata.delay));
      active -= 1;
      return { status: "completed", taskId: task.taskId, index: task.metadata.childIndex };
    }
  };
  const coordinator = new MaxAgentCoordinator({
    orchestrator, maxChildAgents: 4, maxConcurrentTasks: 2
  });
  const result = await coordinator.executeParallel({
    tasks: [
      { prompt: "one", metadata: { delay: 20 } },
      { prompt: "two", metadata: { delay: 5 } },
      { prompt: "three", metadata: { delay: 5 } }
    ]
  });
  assert.equal(result.status, "completed");
  assert.equal(result.completed, 3);
  assert.equal(peak, 2);
  assert.deepEqual(result.results.map((item) => item.index), [0, 1, 2]);
});

test("coordinator rejects empty and oversized plans", async () => {
  const coordinator = new MaxAgentCoordinator({
    orchestrator: { execute: async () => ({ status: "completed" }) },
    maxChildAgents: 2,
    maxConcurrentTasks: 2
  });
  assert.equal((await coordinator.executeParallel({ tasks: [] })).status, "invalid_plan");
  assert.equal((await coordinator.executeParallel({ tasks: Array.from({ length: 9 }, () => ({})) })).status, "invalid_plan");
});

test("coordinator isolates invalid child entries and reports partial completion", async () => {
  const coordinator = new MaxAgentCoordinator({
    orchestrator: {
      async execute(task) {
        if (task.prompt === "fail") return { status: "module_error" };
        return { status: "completed" };
      }
    },
    maxChildAgents: 3,
    maxConcurrentTasks: 2
  });
  const result = await coordinator.executeParallel({
    tasks: [{ prompt: "ok" }, null, { prompt: "fail" }]
  });
  assert.equal(result.status, "partial");
  assert.equal(result.completed, 1);
  assert.equal(result.failed, 2);
  assert.equal(result.results[1].status, "invalid_task");
});
