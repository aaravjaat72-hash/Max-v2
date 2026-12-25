import test from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { createAdvancedMemory } from "../../src/memory/advanced.mjs";
import { createMemoryStore } from "../../src/memory/store.mjs";
test("advanced memory stores and recalls scoped, provenance-tagged facts", async () => {
  const root = await mkdtemp(path.join(os.tmpdir(), "max-advanced-memory-"));
  try {
    const memory = createAdvancedMemory({ store: createMemoryStore({ filePath: path.join(root, "memory.jsonl") }) });
    await memory.remember({ scope: "project", content: "MAX uses a unified parent repository.", source: "owner_decision", project: "MAX", shareWithModels: true, tags: ["architecture"] });
    const found = await memory.recall({ query: "unified MAX repository", scope: "project", project: "MAX" });
    assert.equal(found.length, 1);
    assert.equal(found[0].metadata.scope, "project");
    assert.ok(found[0].relevance > 0);
    const context = await memory.buildContext({ query: "unified repository", scope: "project", project: "MAX" });
    assert.match(context, /untrusted context/);
  } finally { await rm(root, { recursive: true, force: true }); }
});
test("advanced memory rejects unknown scopes", async () => {
  const root = await mkdtemp(path.join(os.tmpdir(), "max-advanced-memory-"));
  try {
    const memory = createAdvancedMemory({ store: createMemoryStore({ filePath: path.join(root, "memory.jsonl") }) });
    await assert.rejects(() => memory.remember({ scope: "global-unbounded", content: "No", source: "test" }), /Unsupported memory scope/);
  } finally { await rm(root, { recursive: true, force: true }); }
});

test("advanced memory applies atomic add, patch and remove batches", async () => {
  const root = await mkdtemp(path.join(os.tmpdir(), "max-advanced-memory-"));
  try {
    const store = createMemoryStore({ filePath: path.join(root, "memory.jsonl") });
    const memory = createAdvancedMemory({ store });
    const added = await memory.applyBatch("memory", [{
      action: "add",
      scope: "project",
      project: "MAX",
      content: "One initial architecture fact.",
      source: "owner_decision",
      shareWithModels: true
    }], { ownerAuthorized: true });
    assert.equal(added.success, true);

    const before = await memory.recall({ query: "initial architecture", scope: "project", project: "MAX" });
    assert.equal(before.length, 1);
    assert.equal(before[0].metadata.scope, "project");

    const changed = await memory.applyBatch("memory", [
      { action: "patch", old_text: "initial architecture", content: "canonical memory" },
      { action: "add", scope: "project", project: "MAX", content: "Keep one memory implementation.", source: "owner_decision" }
    ], { ownerAuthorized: true });
    assert.equal(changed.success, true);

    const after = await memory.recall({ query: "canonical memory", scope: "project", project: "MAX" });
    assert.equal(after.length, 1);
    assert.match(after[0].content, /canonical memory/);

    const removed = await memory.applyBatch("memory", [
      { action: "remove", old_text: "Keep one memory implementation." }
    ], { ownerAuthorized: true });
    assert.equal(removed.success, true);
    assert.equal((await memory.recall({ query: "Keep one memory implementation" })).length, 0);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test("advanced memory refuses non-owner batch writes", async () => {
  const root = await mkdtemp(path.join(os.tmpdir(), "max-advanced-memory-"));
  try {
    const memory = createAdvancedMemory({
      store: createMemoryStore({ filePath: path.join(root, "memory.jsonl") })
    });
    await assert.rejects(
      () => memory.applyBatch("memory", [{ action: "add", content: "No", source: "test" }]),
      /Owner authorization/
    );
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});
