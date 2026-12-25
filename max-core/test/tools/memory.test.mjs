import test from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { createMemoryStore } from "../../src/memory/store.mjs";
import { createAdvancedMemory } from "../../src/memory/advanced.mjs";
import { MaxToolRegistry } from "../../src/tools/registry.mjs";
import { ApprovalRegistry } from "../../src/security/approval-registry.mjs";
import { registerMemoryTools } from "../../src/tools/memory/tools.mjs";

test("agent memory search returns only records explicitly shared with models", async () => {
  const root = await mkdtemp(path.join(os.tmpdir(), "max-memory-tools-"));
  try {
    const memory = createAdvancedMemory({
      store: createMemoryStore({
        filePath: path.join(root, "memory.jsonl"),
        memoryDir: path.join(root, "memories")
      })
    });
    await memory.remember({
      scope: "project", project: "MAX",
      content: "Private architecture note for the owner.",
      source: "owner", shareWithModels: false
    });
    await memory.remember({
      scope: "project", project: "MAX",
      content: "Shared architecture summary for model context.",
      source: "owner", shareWithModels: true
    });

    const registry = new MaxToolRegistry({ approvals: new ApprovalRegistry() });
    registerMemoryTools({ registry, memory });
    const result = await registry.invoke("max.memory.search", {
      query: "architecture", project: "MAX"
    }, { allowedEffects: ["read_only"] });
    assert.equal(result.result.length, 1);
    assert.match(result.result[0].content, /Shared architecture summary/);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test("memory management is atomic and requires an owner approval receipt", async () => {
  const root = await mkdtemp(path.join(os.tmpdir(), "max-memory-tools-"));
  try {
    const memory = createAdvancedMemory({
      store: createMemoryStore({
        filePath: path.join(root, "memory.jsonl"),
        memoryDir: path.join(root, "memories")
      })
    });
    const original = await memory.remember({
      scope: "project", project: "MAX",
      content: "Use one old memory module.",
      source: "owner"
    });
    const approvals = new ApprovalRegistry();
    const registry = new MaxToolRegistry({ approvals });
    registerMemoryTools({ registry, memory });
    const input = {
      target: "memory",
      operations: [
        { action: "patch", old_text: "old memory module", content: "canonical memory store" },
        { action: "add", scope: "project", project: "MAX", content: "Do not duplicate memory implementations.", source: "owner" }
      ]
    };
    const context = {
      taskId: "memory-manage-1",
      target: "memory",
      allowedEffects: ["read_only", "reversible_local_write", "credential_change"]
    };
    await assert.rejects(
      () => registry.invoke("max.memory.manage", input, context),
      /owner approval/
    );
    const approval = approvals.create({
      taskId: "memory-manage-1",
      effect: "credential_change",
      target: "memory"
    });
    const result = await registry.invoke("max.memory.manage", input, {
      ...context, approvalId: approval.approvalId
    });
    assert.equal(result.result.success, true);
    const records = await memory.exportAll({ target: "memory" });
    assert.equal(records.length, 2);
    assert.match(records.find((entry) => entry.id === original.id).content, /canonical memory store/);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});
