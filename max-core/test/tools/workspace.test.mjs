import test from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, readFile, rm, readdir } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { MaxToolRegistry } from "../../src/tools/registry.mjs";
import { ApprovalRegistry } from "../../src/security/approval-registry.mjs";
import { registerWorkspaceTools } from "../../src/tools/workspace/files.mjs";

test("workspace tools write, read and patch only inside the configured workspace", async () => {
  const root = await mkdtemp(path.join(os.tmpdir(), "max-workspace-"));
  try {
    const registry = new MaxToolRegistry({ approvals: new ApprovalRegistry() });
    await registerWorkspaceTools({
      registry,
      config: { runtime: { workspaceRoot: "." } },
      root
    });
    const allowedEffects = ["read_only", "reversible_local_write"];
    await registry.invoke("max.workspace.write", {
      path: "notes/plan.txt",
      content: "MAX uses one canonical memory service."
    }, { taskId: "workspace-test", allowedEffects });
    const read = await registry.invoke("max.workspace.read", {
      path: "notes/plan.txt"
    }, { taskId: "workspace-test", allowedEffects });
    assert.match(read.result.content, /canonical memory service/);
    await registry.invoke("max.workspace.patch", {
      path: "notes/plan.txt",
      oldText: "canonical memory",
      newText: "curated memory"
    }, { taskId: "workspace-test", allowedEffects });
    assert.match(await readFile(path.join(root, "notes", "plan.txt"), "utf8"), /curated memory/);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test("workspace tools reject path traversal and credential files", async () => {
  const root = await mkdtemp(path.join(os.tmpdir(), "max-workspace-"));
  try {
    const registry = new MaxToolRegistry({ approvals: new ApprovalRegistry() });
    await registerWorkspaceTools({
      registry,
      config: { runtime: { workspaceRoot: "." } },
      root
    });
    const allowedEffects = ["read_only", "reversible_local_write"];
    await assert.rejects(
      () => registry.invoke("max.workspace.read", { path: "../outside.txt" }, { allowedEffects }),
      /escapes the configured workspace/
    );
    await assert.rejects(
      () => registry.invoke("max.workspace.write", { path: ".env", content: "secret" }, { allowedEffects }),
      /credential or private-key path/
    );
    await registry.invoke("max.workspace.write", { path: "visible.txt", content: "safe" }, { allowedEffects });
    const names = await readdir(root);
    assert.equal(names.includes(".env"), false);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});
