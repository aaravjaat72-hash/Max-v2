import test from "node:test";
import assert from "node:assert/strict";
import { ApprovalRegistry } from "../../src/security/approval-registry.mjs";
import { MaxOrchestrator } from "../../src/agent/orchestrator.mjs";
import { MaxToolRegistry } from "../../src/tools/registry.mjs";

function makeOrchestrator(routes) {
  const config = {
    runtime: { maxConcurrentTasks: 1, providerTimeoutMs: 3000 },
    agent: { maxTurns: 2, maxTokens: 256 },
    modelRouting: { maxFallbackAttempts: 1, routes: { general: routes, coding: routes } },
    budgets: { maxToolCalls: 4 }
  };
  const audit = async () => {};
  const toolRegistry = new MaxToolRegistry({ audit });
  return new MaxOrchestrator({
    config, approvals: new ApprovalRegistry(), audit, toolRegistry
  });
}

test("MAX uses the next provider only after a retryable read-only failure", async () => {
  const originalFetch = globalThis.fetch;
  let calls = 0;
  globalThis.fetch = async () => {
    calls += 1;
    if (calls === 1) return new Response(JSON.stringify({ error: { message: "429 rate limit exceeded" } }), { status: 429 });
    return new Response(JSON.stringify({ choices: [{ message: { role: "assistant", content: "fallback succeeded" } }] }), { status: 200 });
  };
  try {
    const orchestrator = makeOrchestrator([
      { provider: "primary", model: "model-a", baseUrl: "https://primary.invalid/v1", requireApiKey: false },
      { provider: "backup", model: "model-b", baseUrl: "https://backup.invalid/v1", requireApiKey: false }
    ]);
    const result = await orchestrator.execute({ kind: "general", effect: "read_only", prompt: "Read-only research task" });
    assert.equal(result.status, "completed");
    assert.equal(result.route.provider, "backup");
    assert.equal(result.output, "fallback succeeded");
    assert.equal(result.attempt, 2);
    assert.equal(calls, 2);
  } finally { globalThis.fetch = originalFetch; }
});

test("MAX never retries a local write through a second provider", async () => {
  const originalFetch = globalThis.fetch;
  let calls = 0;
  globalThis.fetch = async () => {
    calls += 1;
    return new Response(JSON.stringify({ error: { message: "503 temporarily unavailable" } }), { status: 503 });
  };
  try {
    const orchestrator = makeOrchestrator([
      { provider: "primary", model: "model-a", baseUrl: "https://primary.invalid/v1", requireApiKey: false },
      { provider: "backup", model: "model-b", baseUrl: "https://backup.invalid/v1", requireApiKey: false }
    ]);
    const result = await orchestrator.execute({ kind: "coding", effect: "reversible_local_write", prompt: "Change a local file" });
    assert.equal(result.status, "module_error");
    assert.equal(calls, 1);
  } finally { globalThis.fetch = originalFetch; }
});
