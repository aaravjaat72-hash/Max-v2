import test from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { MaxScheduler, cronMatches, parseCronExpression } from "../../src/automation/scheduler.mjs";

test("cron parser supports lists, ranges and steps", () => {
  const expression = parseCronExpression("*/15 9-17 * * 1-5");
  assert.equal(expression[0].values.size, 4);
  assert.equal(expression[1].values.has(13), true);
  assert.equal(expression[4].values.has(5), true);
  assert.throws(() => parseCronExpression("not-a-cron"));
  assert.throws(() => parseCronExpression("* * *"));
});

test("cron matching uses the requested timezone and weekday rules", () => {
  const utc = new Date("2026-12-25T03:30:00.000Z"); // 09:00 in Asia/Kolkata
  assert.equal(cronMatches("0 9 * * 1-5", utc, "Asia/Kolkata"), true);
  assert.equal(cronMatches("30 9 * * 1-5", utc, "Asia/Kolkata"), false);
  assert.equal(cronMatches("0 9 1 * 5", utc, "Asia/Kolkata"), true); // DOM or DOW when both restricted
  assert.throws(() => cronMatches("* * * * *", utc, "Not/AZone"), /Invalid IANA time zone/);
});

test("scheduler persists schedules and rejects external-effect automation", async () => {
  const root = await mkdtemp(path.join(os.tmpdir(), "max-scheduler-"));
  const filePath = path.join(root, "schedules.json");
  const orchestrator = { execute: async () => ({ status: "completed", output: "done" }) };
  try {
    const scheduler = new MaxScheduler({ filePath, orchestrator, timezone: "Asia/Kolkata" });
    const created = await scheduler.create({
      name: "Morning review",
      cron: "0 9 * * 1-5",
      kind: "research",
      prompt: "Review public updates"
    });
    assert.equal(created.enabled, true);
    assert.equal(created.effect, "read_only");
    await assert.rejects(() => scheduler.create({
      name: "Unsafe",
      cron: "* * * * *",
      effect: "external_message",
      prompt: "Send a message"
    }), /read_only/);
    await assert.rejects(() => scheduler.create({
      name: "Secret",
      cron: "* * * * *",
      prompt: "Use api_key=supersecret123"
    }), /credential-like/);

    const raw = JSON.parse(await readFile(filePath, "utf8"));
    assert.equal(raw.schedules.length, 1);
    const restored = new MaxScheduler({ filePath, orchestrator, timezone: "Asia/Kolkata" });
    await restored.load();
    assert.equal(restored.list()[0].name, "Morning review");
    assert.equal(restored.list()[0].cron, "0 9 * * 1-5");
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test("scheduler executes each due job once per local calendar minute and records the result", async () => {
  const root = await mkdtemp(path.join(os.tmpdir(), "max-scheduler-"));
  const filePath = path.join(root, "schedules.json");
  let executions = 0;
  try {
    const scheduler = new MaxScheduler({
      filePath,
      timezone: "Asia/Kolkata",
      orchestrator: { execute: async (task) => {
        executions += 1;
        assert.equal(task.effect, "read_only");
        assert.equal(task.metadata.scheduled, true);
        return { status: "completed", output: "summary ready" };
      } }
    });
    const created = await scheduler.create({
      name: "Every minute",
      cron: "* * * * *",
      prompt: "Summarize recent public changes"
    });
    const instant = new Date("2026-12-25T03:30:00.000Z");
    assert.equal((await scheduler.tick(instant)).length, 1);
    assert.equal((await scheduler.tick(new Date(instant.getTime() + 15_000))).length, 0);
    assert.equal(executions, 1);
    assert.equal(scheduler.list()[0].lastStatus, "completed");
    assert.equal(scheduler.list()[0].lastOutput, "summary ready");
    await scheduler.pause(created.id);
    assert.equal((await scheduler.tick(new Date(instant.getTime() + 60_000))).length, 0);
    await scheduler.resume(created.id);
    assert.equal((await scheduler.tick(new Date(instant.getTime() + 60_000))).length, 1);
    await scheduler.delete(created.id);
    assert.equal(scheduler.list().length, 0);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});
