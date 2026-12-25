import test from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { createAdvancedMemory } from "../src/advanced-memory.mjs";
import { createMemoryStore } from "../src/memory-store.mjs";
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
