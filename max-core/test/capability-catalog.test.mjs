import test from "node:test";
import assert from "node:assert/strict";
import { capabilityOwners, getCapability, inspectCapabilities, listCapabilities } from "../src/capability-catalog.mjs";

test("MAX capability catalogue covers the agreed platform areas", () => {
  const ids = new Set(listCapabilities().map((entry) => entry.id));
  for (const id of [
    "planning", "multi-agent", "specialist-agents", "tool-registry", "model-routing", "memory", "task-resumption",
    "self-improvement", "permissions", "audit", "browser", "computer-control",
    "channels", "voice-calling", "scheduling", "plugins", "python-agent",
    "toolsets", "skill-learning", "terminal-backends", "software-development",
    "web-research", "vision-media", "provider-profiles", "server-management"
  ]) {
    assert.equal(ids.has(id), true, "Missing capability: " + id);
  }
  assert.deepEqual(capabilityOwners(), ["max", "aurotrone", "kunomax"]);
});

test("every registered capability resolves to real source paths in the MAX repo", async () => {
  const capabilities = await inspectCapabilities();
  const missing = capabilities.filter((item) => !item.available);
  assert.deepEqual(missing.map((item) => ({ id: item.id, missingPaths: item.missingPaths })), []);
});

test("unknown capability IDs return null", () => {
  assert.equal(getCapability("not-a-real-capability"), null);
});
