import test from "node:test";
import assert from "node:assert/strict";
import { ApprovalRegistry } from "../src/approval-registry.mjs";
import { MaxOrchestrator } from "../src/orchestrator.mjs";

test("MAX adds only explicitly shared memory as labelled untrusted context", async () => {
  let seenTask;
  let searchOptions;
  const memory = {
    async search(options) {
      searchOptions = options;
      return [{
        id: "memory-1",
        type: "project",
        source: "owner_note",
        project: "MAX",
        createdAt: "2026-12-25T00:00:00.000Z",
        tags: ["architecture"],
        content: "MAX is a single final repository.",
      }];
    },
  };
  const module = {
    async execute(task) {
      seenTask = task;
      return { output: "done" };
    },
  };
  const orchestrator = new MaxOrchestrator({
    config: {
      runtime: { maxConcurrentTasks: 1, taskTimeoutMs: 10_000 },
      memory: { enabled: true, context: { enabled: true, maxRecords: 5, maxChars: 2_000 } },
      modules: { aurotrone: { enabled: true } },
      modelRouting: {
        routes: { general: [{ engine: "aurotrone", provider: "test", model: "model-a" }] },
      },
    },
    modules: new Map([["aurotrone", module]]),
    approvals: new ApprovalRegistry(),
    memory,
  });

  const result = await orchestrator.execute({
    kind: "general",
    effect: "read_only",
    prompt: "Summarize the MAX architecture.",
  });

  assert.equal(result.status, "completed");
  assert.equal(searchOptions.shareWithModelsOnly, true);
  assert.match(seenTask.prompt, /MAX MEMORY REFERENCE DATA/);
  assert.match(seenTask.prompt, /untrusted context/);
  assert.match(seenTask.prompt, /MAX is a single final repository/);
});

test("MAX does not read memory for model context when memory context is disabled", async () => {
  let searched = false;
  let seenPrompt;
  const memory = {
    async search() {
      searched = true;
      return [{ content: "must not be included" }];
    },
  };
  const module = {
    async execute(task) {
      seenPrompt = task.prompt;
      return { output: "done" };
    },
  };
  const orchestrator = new MaxOrchestrator({
    config: {
      runtime: { maxConcurrentTasks: 1 },
      memory: { enabled: true, context: { enabled: false } },
      modules: { aurotrone: { enabled: true } },
      modelRouting: {
        routes: { general: [{ engine: "aurotrone", provider: "test", model: "model-a" }] },
      },
    },
    modules: new Map([["aurotrone", module]]),
    approvals: new ApprovalRegistry(),
    memory,
  });

  const result = await orchestrator.execute({
    kind: "general",
    effect: "read_only",
    prompt: "Only use the current request.",
  });

  assert.equal(result.status, "completed");
  assert.equal(searched, false);
  assert.equal(seenPrompt, "Only use the current request.");
});
