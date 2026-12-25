import { access } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");

const CAPABILITIES = Object.freeze([
  { id: "agent-runtime", label: "Single MAX agent loop with bounded tool-calling", owner: "max", area: "intelligence", integration: "native", sourcePaths: ["max-core/src/agent-runtime.mjs", "max-core/src/orchestrator.mjs"] },
  { id: "planning", label: "Dependency-aware task planning", owner: "max", area: "intelligence", integration: "native", sourcePaths: ["max-core/src/planner.mjs"] },
  { id: "multi-agent", label: "Internal bounded specialist coordination", owner: "max", area: "intelligence", integration: "native", sourcePaths: ["max-core/src/agent-coordinator.mjs", "max-core/src/agent-roster.mjs"] },
  { id: "specialist-agents", label: "Planner, researcher, coder, browser, vision, voice and DevOps roles", owner: "max", area: "agents", integration: "native", sourcePaths: ["max-core/src/agent-roster.mjs"] },
  { id: "tool-registry", label: "Schema-aware tool registry with approvals, limits and audit", owner: "max", area: "tools", integration: "native", sourcePaths: ["max-core/src/tool-registry.mjs"] },
  { id: "provider-routing", label: "One OpenAI-compatible provider and model router", owner: "max", area: "models", integration: "native", sourcePaths: ["max-core/src/router.mjs", "max-core/src/agent-runtime.mjs"] },
  { id: "curated-memory", label: "Bounded MEMORY.md and USER.md with atomic edits, locks and ranked recall", owner: "max", area: "intelligence", integration: "native", sourcePaths: ["max-core/src/memory-store.mjs", "max-core/src/advanced-memory.mjs"] },
  { id: "task-resumption", label: "Persistent task ledger and owner-controlled recovery", owner: "max", area: "intelligence", integration: "native", sourcePaths: ["max-core/src/task-ledger.mjs"] },
  { id: "self-improvement", label: "Versioned skills, validation and rollback", owner: "max", area: "learning", integration: "native", sourcePaths: ["max-core/src/skills-registry.mjs", "max-core/src/autonomy-policy.mjs"] },
  { id: "permissions", label: "Approval receipts and action policy", owner: "max", area: "security", integration: "native", sourcePaths: ["max-core/src/policy.mjs", "max-core/src/approval-registry.mjs"] },
  { id: "audit", label: "Persistent action and task audit trail", owner: "max", area: "security", integration: "native", sourcePaths: ["max-core/src/audit.mjs"] },
  { id: "workspace-files", label: "Workspace-bounded list, read, write and exact patch tools", owner: "max", area: "development", integration: "native", sourcePaths: ["max-core/src/native-tools.mjs"] },
  { id: "terminal", label: "Shell-free allowlisted local developer command runner", owner: "max", area: "development", integration: "native", sourcePaths: ["max-core/src/native-tools.mjs"] },
  { id: "browser-cdp", label: "Local Chrome/Chromium control through DevTools Protocol", owner: "max", area: "computer-use", integration: "native", sourcePaths: ["max-core/src/browser-cdp.mjs", "max-core/src/native-tools.mjs"] },
  { id: "dashboard", label: "Local authenticated MAX dashboard", owner: "max", area: "interface", integration: "native", sourcePaths: ["max-ui/index.html", "max-ui/app.js", "max-ui/styles.css"] },
  { id: "api", label: "Authenticated loopback API", owner: "max", area: "interface", integration: "native", sourcePaths: ["max-core/src/server.mjs"] },
  { id: "voice-calling", label: "Voice and telephony integration", owner: "max", area: "communications", integration: "planned", sourcePaths: ["max-core/src/voice/adapter.mjs"] },
  { id: "messaging-channels", label: "Messaging channels and event gateway", owner: "max", area: "communications", integration: "planned", sourcePaths: ["max-core/src/channels/gateway.mjs"] },
  { id: "speech", label: "Speech transcription and text-to-speech adapters", owner: "max", area: "communications", integration: "planned", sourcePaths: ["max-core/src/voice/speech.mjs"] },
  { id: "scheduling", label: "Scheduled tasks and automation", owner: "max", area: "automation", integration: "native", sourcePaths: ["max-core/src/planner.mjs", "max-core/src/task-ledger.mjs"] }
]);

export function listCapabilities({ owner = "max", area } = {}) {
  return CAPABILITIES.filter((item) => (!owner || item.owner === owner) && (!area || item.area === area))
    .map((item) => ({ ...item, sourcePaths: [...item.sourcePaths] }));
}
export function getCapability(id) {
  const item = CAPABILITIES.find((entry) => entry.id === id);
  return item ? { ...item, sourcePaths: [...item.sourcePaths] } : null;
}
export function capabilityOwners() { return ["max"]; }
export async function inspectCapabilities(filters = {}) {
  return Promise.all(listCapabilities(filters).map(async (item) => {
    const checks = await Promise.all(item.sourcePaths.map(async (relativePath) => {
      try { await access(path.join(ROOT, relativePath)); return { path: relativePath, present: true }; }
      catch { return { path: relativePath, present: false }; }
    }));
    return {
      ...item,
      available: item.integration !== "planned" && checks.every((check) => check.present),
      status: item.integration === "planned" ? "planned" : checks.every((check) => check.present) ? "available" : "missing",
      missingPaths: checks.filter((check) => !check.present).map((check) => check.path)
    };
  }));
}
