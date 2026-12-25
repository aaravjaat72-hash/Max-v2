import test from "node:test";
import assert from "node:assert/strict";
import { MaxToolRegistry } from "../../src/tools/registry.mjs";
import { ApprovalRegistry } from "../../src/security/approval-registry.mjs";

test("tool registry validates schemas, custom guards and registered tools", async () => {
  const registry = new MaxToolRegistry();
  registry.register({
    id: "max.echo",
    description: "Echo safe input",
    parameters: {
      type: "object",
      properties: { text: { type: "string", maxLength: 20 } },
      required: ["text"],
      additionalProperties: false
    },
    validate: (input) => typeof input.text === "string",
    handler: async (input) => input.text
  });
  assert.equal(registry.list().length, 1);
  assert.equal((await registry.invoke("max.echo", { text: "hello" })).result, "hello");
  await assert.rejects(() => registry.invoke("max.echo", { text: 2 }), /expected string/);
  await assert.rejects(() => registry.invoke("max.echo", { text: "hello", extra: true }), /Unexpected tool argument/);
  await assert.rejects(() => registry.invoke("max.echo", {}), /Missing required/);
});

test("tool registry enforces task effect ceilings and explicit approvals", async () => {
  const approvals = new ApprovalRegistry();
  const registry = new MaxToolRegistry({ approvals });
  registry.register({
    id: "max.external",
    description: "External action",
    effect: "external_message",
    parameters: { type: "object", properties: {}, additionalProperties: false },
    handler: async () => "sent"
  });
  await assert.rejects(
    () => registry.invoke("max.external", {}, { taskId: "t1", target: "contact", allowedEffects: ["read_only"] }),
    /does not permit/
  );
  await assert.rejects(
    () => registry.invoke("max.external", {}, { taskId: "t1", target: "contact", allowedEffects: ["external_message"] }),
    /approval/
  );
  const receipt = approvals.create({ taskId: "t1", effect: "external_message", target: "contact" });
  assert.equal((await registry.invoke("max.external", {}, {
    taskId: "t1", target: "contact", approvalId: receipt.approvalId, allowedEffects: ["external_message"]
  })).result, "sent");
});

test("tool registry rejects unknown side-effect classes", () => {
  const registry = new MaxToolRegistry();
  assert.throws(
    () => registry.register({ id: "max.invalid.effect", description: "Must not register", effect: "unrestricted", handler() {} }),
    /Unsupported tool effect/
  );
});
