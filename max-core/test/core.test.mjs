import test from "node:test";
import assert from "node:assert/strict";
import { ApprovalRegistry } from "../src/approval-registry.mjs";
import { normalizeTask, requiresApproval } from "../src/policy.mjs";
import { resolveModelRoute } from "../src/router.mjs";
import { MaxOrchestrator } from "../src/orchestrator.mjs";

test("task validation rejects unknown effects and oversized prompts", () => {
  assert.throws(() => normalizeTask({ kind: "general", effect: "unknown", prompt: "hello" }));
  assert.throws(() => normalizeTask({ kind: "general", prompt: "x".repeat(100_001) }));
});

test("external side effects require explicit approval", () => {
  assert.equal(requiresApproval("phone_call"), true);
  assert.equal(requiresApproval("external_message"), true);
  assert.equal(requiresApproval("read_only"), false);
});

test("model router selects task-specific route before fallback", () => {
  const route = resolveModelRoute("coding", {
    routes: {
      coding: [{ module: "kunomax", provider: "openai", model: "coding-model" }],
      fallback: [{ module: "aurotrone", provider: "openai", model: "default-model" }],
    },
  });
  assert.equal(route.module, "kunomax");
  assert.equal(route.model, "coding-model");
});

test("approval receipt is single-use and bound to the exact action", () => {
  let now = 1_000;
  const registry = new ApprovalRegistry({ ttlMs: 5_000, now: () => now });
  const receipt = registry.create({
    taskId: "task-1",
    effect: "phone_call",
    target: "verified-contact",
  });
  const exactTask = {
    taskId: "task-1",
    effect: "phone_call",
    target: "verified-contact",
  };
  assert.equal(registry.consume(receipt.approvalId, exactTask), true);
  assert.equal(registry.consume(receipt.approvalId, exactTask), false);

  const other = registry.create({ taskId: "task-2", effect: "purchase", target: "item-1" });
  assert.equal(registry.consume(other.approvalId, { ...exactTask, taskId: "task-3" }), false);
  now += 6_000;
  assert.equal(registry.consume(other.approvalId, { taskId: "task-2", effect: "purchase", target: "item-1" }), false);
});

test("orchestrator blocks an external action until approval is supplied", async () => {
  const approvals = new ApprovalRegistry();
  let executions = 0;
  const fakeEngine = {
    async execute() {
      executions += 1;
      return { output: "ok" };
    },
  };
  const config = {
    runtime: { maxConcurrentTasks: 1, maxRetries: 0, taskTimeoutMs: 1000 },
    modelRouting: {
      routes: {
        general: [{ module: "aurotrone", provider: "test", model: "test-model" }],
      },
    },
  };
  const orchestrator = new MaxOrchestrator({
    config,
    modules: new Map([["aurotrone", fakeEngine]]),
    approvals,
  });

  const task = {
    taskId: "call-1",
    kind: "general",
    effect: "phone_call",
    target: "verified-contact",
    prompt: "Place the approved call.",
  };

  const blocked = await orchestrator.execute(task);
  assert.equal(blocked.status, "approval_required");
  assert.equal(executions, 0);

  const receipt = approvals.create({
    taskId: task.taskId,
    effect: task.effect,
    target: task.target,
  });
  const completed = await orchestrator.execute({ ...task, approvalId: receipt.approvalId });
  assert.equal(completed.status, "completed");
  assert.equal(executions, 1);
});


test("orchestrator fails closed when the pre-dispatch audit write fails", async () => {
  let executions = 0;
  const fakeEngine = {
    async execute() {
      executions += 1;
      return { output: "should not run" };
    },
  };
  const orchestrator = new MaxOrchestrator({
    config: {
      runtime: { maxConcurrentTasks: 1, maxRetries: 0, taskTimeoutMs: 1000 },
      modelRouting: {
        routes: {
          general: [{ module: "aurotrone", provider: "test", model: "test-model" }],
        },
      },
    },
    modules: new Map([["aurotrone", fakeEngine]]),
    approvals: new ApprovalRegistry(),
    audit: async () => { throw new Error("disk unavailable"); },
  });

  const result = await orchestrator.execute({
    taskId: "audit-check",
    kind: "general",
    effect: "read_only",
    prompt: "Run a harmless diagnostic.",
  });
  assert.equal(result.status, "audit_unavailable");
  assert.equal(executions, 0);
});
