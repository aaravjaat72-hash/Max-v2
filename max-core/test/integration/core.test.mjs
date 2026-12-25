import test from "node:test";
import assert from "node:assert/strict";
import { ApprovalRegistry } from "../../src/security/approval-registry.mjs";
import { normalizeTask, requiresApproval } from "../../src/security/policy.mjs";
import { resolveModelRoute, resolveModelRoutes } from "../../src/providers/router.mjs";

test("task validation rejects unknown effects and oversized prompts", () => {
  assert.throws(() => normalizeTask({ kind: "general", effect: "unknown", prompt: "hello" }));
  assert.throws(() => normalizeTask({ kind: "general", prompt: "x".repeat(100_001) }));
});

test("external side effects are classified as approval-required", () => {
  assert.equal(requiresApproval("phone_call"), true);
  assert.equal(requiresApproval("external_message"), true);
  assert.equal(requiresApproval("read_only"), false);
});

test("provider router selects task-specific routes before fallback and deduplicates them", () => {
  const routes = resolveModelRoutes("coding", {
    routes: {
      coding: [{ provider: "openai", model: "coding-model" }],
      fallback: [{ provider: "openai", model: "coding-model" }, { provider: "nvidia", model: "fallback-model" }]
    }
  });
  assert.equal(routes.length, 2);
  assert.equal(resolveModelRoute("coding", { routes: { coding: routes } }).model, "coding-model");
});

test("a request-scoped provider route wins without mutating global config", () => {
  const config = { routes: { general: [{ provider: "groq", model: "fallback" }] } };
  const route = resolveModelRoute("general", config, { provider: "nvidia", model: "fast-reasoner" });
  assert.equal(route.provider, "nvidia");
  assert.equal(route.model, "fast-reasoner");
  assert.equal(config.routes.general[0].provider, "groq");
});

test("approval receipts are single-use and bound to the exact task, effect and target", () => {
  let now = 1000;
  const registry = new ApprovalRegistry({ ttlMs: 5000, now: () => now });
  const receipt = registry.create({ taskId: "task-1", effect: "phone_call", target: "verified-contact" });
  const exact = { taskId: "task-1", effect: "phone_call", target: "verified-contact" };
  assert.equal(registry.consume(receipt.approvalId, exact), true);
  assert.equal(registry.consume(receipt.approvalId, exact), false);
  const other = registry.create({ taskId: "task-2", effect: "purchase", target: "item-1" });
  assert.equal(registry.consume(other.approvalId, { ...exact, taskId: "task-3" }), false);
  now += 6000;
  assert.equal(registry.consume(other.approvalId, { taskId: "task-2", effect: "purchase", target: "item-1" }), false);
});
