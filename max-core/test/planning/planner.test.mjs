import test from "node:test";
import assert from "node:assert/strict";
import { buildExecutionBatches, createPlan, executePlan } from "../../src/planning/planner.mjs";

test("planner creates dependency-aware execution batches", () => {
  const plan = createPlan({
    title: "Research and report",
    objective: "Gather information and prepare a report.",
    steps: [
      { id: "research", kind: "research", prompt: "Collect public source material." },
      { id: "compare", kind: "reasoning", prompt: "Compare the collected sources.", dependsOn: ["research"] },
      { id: "draft", kind: "coding", effect: "reversible_local_write", prompt: "Draft the report locally.", dependsOn: ["compare"] },
      { id: "parallel-a", prompt: "Independent check A." },
      { id: "parallel-b", prompt: "Independent check B." }
    ]
  });
  assert.deepEqual(plan.batches, [
    ["research", "parallel-a", "parallel-b"],
    ["compare"],
    ["draft"]
  ]);
});

test("planner rejects unknown dependencies and cycles", () => {
  assert.throws(() => createPlan({
    title: "Bad plan", objective: "Test dependencies",
    steps: [{ id: "one", prompt: "Do one", dependsOn: ["missing"] }]
  }), /Unknown dependency/);

  assert.throws(() => buildExecutionBatches([
    { id: "one", dependsOn: ["two"] },
    { id: "two", dependsOn: ["one"] }
  ]), /cycle/);
});

test("planner rejects excessive steps and invalid task effects", () => {
  assert.throws(() => createPlan({
    title: "Too many", objective: "Too many steps",
    steps: Array.from({ length: 17 }, (_, index) => ({ id: "s" + index, prompt: "Task " + index }))
  }), /between 1 and 16/);

  assert.throws(() => createPlan({
    title: "Invalid", objective: "Invalid effect",
    steps: [{ id: "step", effect: "unrestricted", prompt: "Run" }]
  }), /Unsupported task effect/);
});

test("plan executor runs later steps only after dependencies complete", async () => {
  const seen = [];
  const coordinator = {
    async executeParallel({ tasks }) {
      const results = tasks.map((task) => {
        seen.push(task.metadata.planStepId);
        return { status: task.metadata.planStepId === "first" ? "completed" : "completed" };
      });
      return { status: "completed", results };
    }
  };
  const plan = createPlan({
    title: "Ordered plan",
    objective: "Run two dependent tasks.",
    steps: [
      { id: "first", prompt: "First task" },
      { id: "second", prompt: "Second task", dependsOn: ["first"] }
    ]
  });
  const result = await executePlan(plan, coordinator);
  assert.deepEqual(seen, ["first", "second"]);
  assert.equal(result.status, "completed");
  assert.equal(result.completed, 2);
});

test("plan executor blocks dependent tasks after a failed step", async () => {
  const coordinator = {
    async executeParallel({ tasks }) {
      return {
        status: "failed",
        results: tasks.map(() => ({ status: "failed", message: "test failure" }))
      };
    }
  };
  const result = await executePlan({
    title: "Blocked plan",
    objective: "Do not continue after a failed dependency.",
    steps: [
      { id: "first", prompt: "Fail this step" },
      { id: "second", prompt: "Must not run", dependsOn: ["first"] }
    ]
  }, coordinator);
  assert.equal(result.failed, 1);
  assert.equal(result.blocked, 1);
  assert.equal(result.results[1].status, "blocked_dependency");
});
