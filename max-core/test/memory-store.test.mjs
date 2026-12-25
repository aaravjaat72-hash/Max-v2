import test from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { createMemoryStore } from "../src/memory-store.mjs";

async function withStore(callback, options = {}) {
  const directory = await mkdtemp(path.join(os.tmpdir(), "max-memory-"));
  try {
    const store = createMemoryStore({
      filePath: path.join(directory, "memory.jsonl"),
      ...options,
    });
    await callback(store);
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
}

test("memory stores provenance fields and searches by content, type and tags", async () => {
  await withStore(async (store) => {
    const saved = await store.remember({
      type: "project",
      content: "MAX uses one final repository with two incorporated source modules.",
      source: "owner_note",
      project: "MAX",
      tags: ["architecture", "integration"],
      metadata: { status: "active" },
    });

    assert.equal(saved.type, "project");
    assert.equal(saved.source, "owner_note");
    assert.equal(saved.project, "MAX");

    const found = await store.search({ query: "incorporated modules", project: "MAX" });
    assert.equal(found.length, 1);
    assert.equal(found[0].id, saved.id);
  });
});

test("credential-like values are not written to persistent memory", async () => {
  await withStore(async (store) => {
    await assert.rejects(
      store.remember({
        type: "note",
        content: "api_key=sk-abcdefghijklmnopqrstuvwxyz123456",
        source: "manual",
      }),
      /Credential-like content cannot be stored/,
    );
  });
});

test("sensitive memory is blocked unless explicitly enabled by policy", async () => {
  await withStore(async (store) => {
    await assert.rejects(
      store.remember({
        type: "note",
        content: "Sensitive personal information",
        source: "manual",
        sensitivity: "sensitive",
      }),
      /Sensitive memory is disabled/,
    );
  });
});

test("memory deletion is owner-only and rewrites the JSONL store", async () => {
  await withStore(async (store) => {
    const saved = await store.remember({
      type: "decision",
      content: "Use MAX as the only final repository.",
      source: "owner_decision",
    });

    await assert.rejects(store.delete(saved.id), /Owner authorization/);
    assert.equal(await store.delete(saved.id, { ownerAuthorized: true }), true);
    assert.equal((await store.search({ query: "final repository" })).length, 0);
    assert.equal(await store.delete(saved.id, { ownerAuthorized: true }), false);
  });
});

test("memory export returns stored records without mutating the store", async () => {
  await withStore(async (store) => {
    await store.remember({ type: "note", content: "First note", source: "manual" });
    await store.remember({ type: "note", content: "Second note", source: "manual" });
    const exported = await store.exportAll();
    assert.equal(exported.length, 2);
    assert.equal((await store.search({ query: "note" })).length, 2);
  });
});
