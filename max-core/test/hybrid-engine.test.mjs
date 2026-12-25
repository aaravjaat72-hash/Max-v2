import test from "node:test";
import assert from "node:assert/strict";
import { executeHybridTask } from "../src/hybrid-engine.mjs";
import { resolveModelRoute } from "../src/router.mjs";

const route = {
  module: "hybrid",
  engines: [
    { module: "aurotrone", provider: "nvidia", model: "model-a" },
    { module: "kunomax", provider: "nvidia", model: "model-b" }
  ],
  synthesis: { module: "aurotrone", provider: "nvidia", model: "model-synthesis" }
};

test("router selects a valid dual-engine route only when hybrid mode is requested", () => {
  const config = { routes: { research: [route] } };
  assert.equal(resolveModelRoute("research", config, "hybrid")?.module, "hybrid");
  assert.equal(resolveModelRoute("research", config, "aurotrone"), null);
  assert.equal(resolveModelRoute("research", config, "auto")?.module, "hybrid");
});

test("MAX Hybrid runs both independent agents and synthesizes one final response", async () => {
  const calls = [];
  const modules = new Map([
    ["aurotrone", { async execute(task, modelRoute) {
      calls.push({ module: "aurotrone", role: task.metadata.maxHybridRole, model: modelRoute.model });
      if (task.metadata.maxHybridRole === "final-synthesis") {
        assert.match(task.prompt, /Aurotrone report/);
        assert.match(task.prompt, /Kunomax report/);
        return { output: "Unified MAX answer." };
      }
      return { output: "Aurotrone report" };
    }}],
    ["kunomax", { async execute(task, modelRoute) {
      calls.push({ module: "kunomax", role: task.metadata.maxHybridRole, model: modelRoute.model });
      return { output: "Kunomax report" };
    }}]
  ]);

  const result = await executeHybridTask({
    task: { taskId: "hybrid-1", kind: "research", effect: "read_only", prompt: "Research this topic", metadata: {} },
    route, modules, timeoutMs: 5000
  });

  assert.equal(result.status, "completed");
  assert.equal(result.output, "Unified MAX answer.");
  assert.deepEqual(calls.map((item) => item.role), ["independent-analysis", "independent-analysis", "final-synthesis"]);
  assert.equal(result.engines.length, 2);
});

test("MAX Hybrid never duplicates a write or external side effect across both agents", async () => {
  let calls = 0;
  const modules = new Map([
    ["aurotrone", { async execute() { calls += 1; } }],
    ["kunomax", { async execute() { calls += 1; } }]
  ]);
  await assert.rejects(
    executeHybridTask({
      task: { effect: "reversible_local_write", prompt: "Change a file", metadata: {} },
      route, modules, timeoutMs: 5000
    }),
    /read-only tasks/
  );
  assert.equal(calls, 0);
});

test("MAX Hybrid reports partial completion when one native agent is unavailable", async () => {
  const modules = new Map([
    ["aurotrone", { async execute(task) {
      if (task.metadata.maxHybridRole === "final-synthesis") return { output: "Partial answer" };
      return { output: "Aurotrone report" };
    }}]
  ]);
  const result = await executeHybridTask({
    task: { kind: "research", effect: "read_only", prompt: "Research", metadata: {} },
    route, modules, timeoutMs: 5000
  });
  assert.equal(result.status, "partial");
  assert.equal(result.engines.find((item) => item.module === "kunomax").status, "unavailable");
});
