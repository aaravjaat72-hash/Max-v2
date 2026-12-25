import test from "node:test";
import assert from "node:assert/strict";
import { buildAgentAssignment, getAgentRole, listAgentRoles, recommendAgentRole } from "../src/agent-roster.mjs";
test("MAX exposes specialist roles for its task kinds", () => {
  const roles = listAgentRoles();
  assert.ok(roles.some((role) => role.id === "coder"));
  assert.ok(roles.some((role) => role.id === "browser-operator"));
  assert.ok(roles.some((role) => role.id === "voice-operator"));
  assert.equal(recommendAgentRole("coding"), "coder");
});
test("role assignments carry required capability grants", () => {
  const assignment = buildAgentAssignment({ role: "coder", kind: "coding", effect: "reversible_local_write", prompt: "Fix a local test." });
  assert.equal(assignment.role, "coder");
  assert.ok(assignment.requiredCapabilities.includes("terminal-backends"));
});
test("roles cannot exceed their declared effect permissions", () => {
  assert.throws(() => buildAgentAssignment({ role: "researcher", kind: "research", effect: "phone_call", prompt: "Call someone." }), /not permitted/);
  assert.equal(getAgentRole("not-real"), null);
});
