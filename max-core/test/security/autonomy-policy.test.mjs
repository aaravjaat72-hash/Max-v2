import test from "node:test";
import assert from "node:assert/strict";
import { canAutoPromoteSkill, evaluateAction, resolveAutonomyMode } from "../../src/security/autonomy-policy.mjs";

test("unknown autonomy modes fail closed to supervised mode", () => {
  assert.equal(resolveAutonomyMode({ autonomy: { mode: "unlimited" } }), "supervised");
});

test("autonomous mode still requires approval for external side effects", () => {
  const decision = evaluateAction({
    effect: "phone_call",
    config: { autonomy: { mode: "autonomous" } }
  });
  assert.equal(decision.allowed, false);
  assert.equal(decision.approvalRequired, true);
});

test("protected system changes always require owner authorization", () => {
  const denied = evaluateAction({
    effect: "reversible_local_write",
    changeType: "security",
    config: { autonomy: { mode: "autonomous" } }
  });
  assert.equal(denied.allowed, false);
  const allowed = evaluateAction({
    effect: "reversible_local_write",
    changeType: "security",
    ownerAuthorized: true,
    config: { autonomy: { mode: "autonomous" } }
  });
  assert.equal(allowed.allowed, true);
});

test("only low-risk skills with passing checks can auto-promote", () => {
  const config = { selfImprovement: { enabled: true, autoPromoteLowRisk: true } };
  assert.equal(canAutoPromoteSkill({ risk: "low", config, validation: { passed: true, checks: [{ status: "passed" }] } }), true);
  assert.equal(canAutoPromoteSkill({ risk: "security", config, validation: { passed: true, checks: [{ status: "passed" }] } }), false);
  assert.equal(canAutoPromoteSkill({ risk: "low", config, validation: { passed: true, checks: [{ status: "failed" }] } }), false);
});
