import test from "node:test";
import assert from "node:assert/strict";
import { MaxToolRegistry } from "../src/tool-registry.mjs";
import { ApprovalRegistry } from "../src/approval-registry.mjs";
test("tool registry validates and lists registered tools", async () => {
  const registry = new MaxToolRegistry();
  registry.register({ id: "max.echo", description: "Echo safe input", validate: (input) => typeof input.text === "string", handler: async (input) => input.text });
  assert.equal(registry.list().length, 1);
  assert.equal((await registry.invoke("max.echo", { text: "hello" })).result, "hello");
  await assert.rejects(() => registry.invoke("max.echo", { text: 2 }), /validation failed/);
});
test("tool registry enforces approvals for external effects", async () => {
  const approvals = new ApprovalRegistry();
  const registry = new MaxToolRegistry({ approvals });
  registry.register({ id: "max.external", description: "External action", effect: "external_message", handler: async () => "sent" });
  await assert.rejects(() => registry.invoke("max.external", {}, { taskId: "t1", target: "contact" }), /approval/);
  const receipt = approvals.create({ taskId: "t1", effect: "external_message", target: "contact" });
  assert.equal((await registry.invoke("max.external", {}, { taskId: "t1", target: "contact", approvalId: receipt.approvalId })).result, "sent");
});

test("tool registry rejects unknown side-effect classes", () => {
  const registry = new MaxToolRegistry();
  assert.throws(
    () => registry.register({ id: "max.invalid.effect", description: "Must not register", effect: "unrestricted", handler() {} }),
    /Unsupported tool effect/
  );
});
