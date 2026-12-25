import test from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { TaskLedger } from "../../src/storage/task-ledger.mjs";

test("task ledger persists state and recovers queued or paused work", async () => {
  const root = await mkdtemp(path.join(os.tmpdir(), "max-ledger-"));
  const filePath = path.join(root, "tasks.jsonl");
  try {
    const ledger = new TaskLedger({ filePath });
    const created = await ledger.create({ taskId: "task-1", kind: "research", prompt: "Research a topic" });
    assert.equal(created.status, "queued");
    await ledger.transition("task-1", "running");
    await ledger.transition("task-1", "paused");

    const restored = new TaskLedger({ filePath });
    assert.equal((await restored.get("task-1")).status, "paused");
    assert.deepEqual((await restored.recoverable()).map((entry) => entry.taskId), ["task-1"]);
    const resumed = await restored.resume("task-1");
    assert.equal(resumed.status, "queued");
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test("external-effect tasks need a fresh approval receipt to resume", async () => {
  const root = await mkdtemp(path.join(os.tmpdir(), "max-ledger-"));
  try {
    const ledger = new TaskLedger({ filePath: path.join(root, "tasks.jsonl") });
    await ledger.create({ taskId: "call-1", effect: "phone_call", prompt: "Call a contact" });
    await ledger.transition("call-1", "running");
    await ledger.transition("call-1", "approval_required");
    await assert.rejects(() => ledger.resume("call-1"), /fresh owner approval/);
    const resumed = await ledger.resume("call-1", { approvalId: "receipt-123" });
    assert.equal(resumed.approvalId, "receipt-123");
    assert.equal(resumed.status, "queued");
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test("failed task retry requires owner authorization", async () => {
  const root = await mkdtemp(path.join(os.tmpdir(), "max-ledger-"));
  try {
    const ledger = new TaskLedger({ filePath: path.join(root, "tasks.jsonl") });
    await ledger.create({ taskId: "fail-1", prompt: "Try task" });
    await ledger.transition("fail-1", "running");
    await ledger.transition("fail-1", "failed", { error: "temporary failure" });
    await assert.rejects(() => ledger.resume("fail-1"), /Owner authorization/);
    assert.equal((await ledger.resume("fail-1", { ownerAuthorized: true })).status, "queued");
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test("credential-like task prompts are not persisted", async () => {
  const root = await mkdtemp(path.join(os.tmpdir(), "max-ledger-"));
  try {
    const ledger = new TaskLedger({ filePath: path.join(root, "tasks.jsonl") });
    await assert.rejects(
      () => ledger.create({ prompt: "Use api_key=supersecret123 to connect" }),
      /Credential-like/
    );
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});


test("orphaned queued task can be resumed after a process restart", async () => {
  const root = await mkdtemp(path.join(os.tmpdir(), "max-ledger-"));
  try {
    const filePath = path.join(root, "tasks.jsonl");
    const first = new TaskLedger({ filePath });
    await first.create({ taskId: "orphan-queued", kind: "coding", prompt: "Continue a queued task" });
    const recovered = new TaskLedger({ filePath });
    const resumed = await recovered.resume("orphan-queued");
    assert.equal(resumed.status, "queued");
    await recovered.transition("orphan-queued", "running");
    assert.equal((await recovered.get("orphan-queued")).status, "running");
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});
