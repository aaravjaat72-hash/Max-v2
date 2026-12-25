import test from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { SkillsRegistry } from "../../src/skills/registry.mjs";

test("MAX skill proposals require validation and preserve versions", async () => {
  const root = await mkdtemp(path.join(os.tmpdir(), "max-skills-"));
  try {
    const registry = new SkillsRegistry({
      rootPath: root,
      config: { selfImprovement: { enabled: true, autoPromoteLowRisk: true } }
    });
    const first = await registry.propose({ name: "research-helper", risk: "low", content: "# Research helper\nUse trusted sources and record citations." });
    await assert.rejects(() => registry.promote({ proposalId: first.id, validation: { passed: false, checks: [] } }), /validation evidence/);
    const promoted = await registry.promote({
      proposalId: first.id,
      validation: { passed: true, checks: [{ name: "markdown check", status: "passed" }] }
    });
    assert.equal(promoted.autoPromoted, true);
    assert.equal((await registry.readActive("research-helper")).version, "v001");

    const second = await registry.propose({ name: "research-helper", risk: "low", content: "# Research helper v2\nUse independent evidence and note uncertainty." });
    await registry.promote({ proposalId: second.id, validation: { passed: true, checks: [{ status: "passed" }] } });
    assert.equal((await registry.readActive("research-helper")).version, "v002");
    await assert.rejects(() => registry.rollback({ name: "research-helper", version: "v001" }), /Owner authorization/);
    await registry.rollback({ name: "research-helper", version: "v001", ownerAuthorized: true });
    assert.equal((await registry.readActive("research-helper")).version, "v001");
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test("security-sensitive skills cannot auto-promote", async () => {
  const root = await mkdtemp(path.join(os.tmpdir(), "max-skills-"));
  try {
    const registry = new SkillsRegistry({
      rootPath: root,
      config: { selfImprovement: { enabled: true, autoPromoteLowRisk: true } }
    });
    const proposal = await registry.propose({ name: "security-policy", risk: "security", content: "# Security policy\nKeep owner approval mandatory." });
    await assert.rejects(() => registry.promote({
      proposalId: proposal.id,
      validation: { passed: true, checks: [{ status: "passed" }] }
    }), /Owner approval/);
    const promoted = await registry.promote({
      proposalId: proposal.id,
      ownerAuthorized: true,
      validation: { passed: true, checks: [{ name: "manual review", status: "passed" }] }
    });
    assert.equal(promoted.status, "promoted");
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});
