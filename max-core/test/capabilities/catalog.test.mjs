import test from "node:test";
import assert from "node:assert/strict";
import { capabilityOwners, getCapability, inspectCapabilities, listCapabilities } from "../../src/capabilities/catalog.mjs";

test("the universal capability catalogue describes MAX's curated implementation", () => {
  const ids = new Set(listCapabilities().map((entry) => entry.id));
  for (const id of [
    "agent-runtime", "planning", "multi-agent", "specialist-agents", "tool-registry",
    "provider-routing", "curated-memory", "task-recovery", "self-improvement", "permissions",
    "audit", "workspace-files", "terminal", "browser-cdp", "dashboard", "api",
    "voice-calling", "messaging-channels", "speech", "scheduling"
  ]) assert.equal(ids.has(id), true, "Missing capability: " + id);
  assert.deepEqual(capabilityOwners(), ["max"]);
});

test("every implemented capability resolves to real source paths", async () => {
  const capabilities = await inspectCapabilities();
  const unavailable = capabilities.filter((item) => item.integration !== "planned" && !item.available);
  assert.deepEqual(unavailable.map((item) => ({ id: item.id, missingPaths: item.missingPaths })), []);
  assert.ok(capabilities.some((item) => item.integration === "planned" && item.status === "planned"));
});

test("unknown capability IDs return null", () => {
  assert.equal(getCapability("not-a-real-capability"), null);
});
