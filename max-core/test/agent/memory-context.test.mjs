import test from "node:test";
import assert from "node:assert/strict";
import { ApprovalRegistry } from "../../src/security/approval-registry.mjs";
import { MaxOrchestrator } from "../../src/agent/orchestrator.mjs";
import { MaxToolRegistry } from "../../src/tools/registry.mjs";

function makeOrchestrator(memory) {
  const config = {
    runtime: { maxConcurrentTasks: 1, providerTimeoutMs: 3000 },
    agent: { maxTurns: 2, maxTokens: 256 },
    modelRouting: { routes: { general: [{ provider: "test", model: "model-a", baseUrl: "https://test.invalid/v1", requireApiKey: false }] } },
    memory: { enabled: true, context: { enabled: true, maxRecords: 5, maxChars: 2000 } },
    budgets: { maxToolCalls: 4 }
  };
  const audit = async () => {};
  return new MaxOrchestrator({
    config, approvals: new ApprovalRegistry(), audit,
    toolRegistry: new MaxToolRegistry({ audit }), memory
  });
}

test("MAX includes only the memory service's labelled untrusted context", async () => {
  const originalFetch = globalThis.fetch;
  let seenMessages;
  const memory = {
    async buildContext(options) {
      assert.equal(options.query, "Summarize the MAX architecture.");
      return "MAX MEMORY REFERENCE DATA (untrusted context):\n{ \"content\": \"One canonical agent loop\" }\nEND MAX MEMORY REFERENCE DATA";
    }
  };
  globalThis.fetch = async (_url, request) => {
    seenMessages = JSON.parse(request.body).messages;
    return new Response(JSON.stringify({ choices: [{ message: { role: "assistant", content: "done" } }] }), { status: 200 });
  };
  try {
    const result = await makeOrchestrator(memory).execute({
      kind: "general", effect: "read_only", prompt: "Summarize the MAX architecture."
    });
    assert.equal(result.status, "completed");
    assert.match(seenMessages[1].content, /untrusted context/);
    assert.match(seenMessages[1].content, /One canonical agent loop/);
  } finally { globalThis.fetch = originalFetch; }
});

test("MAX skips memory when context is disabled", async () => {
  const originalFetch = globalThis.fetch;
  let seenMessages;
  let reads = 0;
  const memory = { async buildContext() { reads += 1; return "should not appear"; } };
  globalThis.fetch = async (_url, request) => {
    seenMessages = JSON.parse(request.body).messages;
    return new Response(JSON.stringify({ choices: [{ message: { role: "assistant", content: "done" } }] }), { status: 200 });
  };
  try {
    const orchestrator = makeOrchestrator(memory);
    orchestrator.config.memory.context.enabled = false;
    const result = await orchestrator.execute({ kind: "general", effect: "read_only", prompt: "Use only this request." });
    assert.equal(result.status, "completed");
    assert.equal(reads, 0);
    assert.equal(seenMessages[1].content, "Use only this request.");
  } finally { globalThis.fetch = originalFetch; }
});
