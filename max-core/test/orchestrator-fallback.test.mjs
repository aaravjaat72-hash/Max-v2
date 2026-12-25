import test from "node:test";
import assert from "node:assert/strict";
import { ApprovalRegistry } from "../src/approval-registry.mjs";
import { MaxOrchestrator } from "../src/orchestrator.mjs";

function baseConfig(effectRoutes) {
  return {
    runtime: { maxConcurrentTasks: 3, taskTimeoutMs: 10_000 },
    modelRouting: {
      maxFallbackAttempts: 2,
      routes: { general: effectRoutes },
    },
    modules: {
      aurotrone: { enabled: true },
      kunomax: { enabled: true },
    },
  };
}

test("MAX uses the next configured module for a retryable read-only failure", async () => {
  let primaryCalls = 0;
  let fallbackCalls = 0;
  const primary = {
    async execute() {
      primaryCalls += 1;
      const error = new Error("429 rate limit exceeded");
      error.retryable = true;
      throw error;
    },
  };
  const fallback = {
    async execute() {
      fallbackCalls += 1;
      return { output: "fallback succeeded" };
    },
  };
  const orchestrator = new MaxOrchestrator({
    config: baseConfig([
      { engine: "aurotrone", provider: "provider-a", model: "model-a" },
      { engine: "kunomax", provider: "provider-b", model: "model-b" },
    ]),
    engines: new Map([["aurotrone", primary], ["kunomax", fallback]]),
    approvals: new ApprovalRegistry(),
  });

  const result = await orchestrator.execute({
    kind: "general",
    effect: "read_only",
    prompt: "Read-only research task",
  });

  assert.equal(result.status, "completed");
  assert.equal(result.engine, "kunomax");
  assert.equal(result.attempt, 2);
  assert.equal(primaryCalls, 1);
  assert.equal(fallbackCalls, 1);
});

test("MAX never retries a local write on another provider after a failure", async () => {
  let fallbackCalls = 0;
  const primary = {
    async execute() {
      throw new Error("temporary provider failure");
    },
  };
  const fallback = {
    async execute() {
      fallbackCalls += 1;
      return { output: "must not run" };
    },
  };
  const orchestrator = new MaxOrchestrator({
    config: baseConfig([
      { engine: "aurotrone", provider: "provider-a", model: "model-a" },
      { engine: "kunomax", provider: "provider-b", model: "model-b" },
    ]),
    engines: new Map([["aurotrone", primary], ["kunomax", fallback]]),
    approvals: new ApprovalRegistry(),
  });

  const result = await orchestrator.execute({
    kind: "general",
    effect: "reversible_local_write",
    prompt: "Make a local file change",
  });

  assert.equal(result.status, "module_error");
  assert.equal(fallbackCalls, 0);
});
