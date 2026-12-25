import { access } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../..");

const CAPABILITIES = Object.freeze([
  { id: "agent-runtime", label: "Single MAX agent loop with bounded tool calling", area: "intelligence", integration: "native", sourcePaths: ["max-core/src/agent/loop.mjs", "max-core/src/agent/orchestrator.mjs"] },
  { id: "planning", label: "Dependency-aware task planning", area: "intelligence", integration: "native", sourcePaths: ["max-core/src/planning/planner.mjs"] },
  { id: "multi-agent", label: "Bounded specialist-task coordination", area: "intelligence", integration: "native", sourcePaths: ["max-core/src/agent/coordinator.mjs", "max-core/src/agent/roster.mjs"] },
  { id: "specialist-agents", label: "Planner, researcher, coder, browser, vision, voice, DevOps and auditor roles", area: "agents", integration: "native", sourcePaths: ["max-core/src/agent/roster.mjs"] },
  { id: "tool-registry", label: "Schema-aware tool registry with effect ceilings, approvals, timeouts and audit", area: "tools", integration: "native", sourcePaths: ["max-core/src/tools/registry.mjs"] },
  { id: "provider-routing", label: "OpenAI-compatible provider/model routing with safe read-only fallback", area: "models", integration: "native", sourcePaths: ["max-core/src/providers/router.mjs", "max-core/src/agent/loop.mjs"] },
  { id: "curated-memory", label: "Bounded MEMORY.md and USER.md with atomic edits, locks, provenance and ranked recall", area: "intelligence", integration: "native", sourcePaths: ["max-core/src/memory/store.mjs", "max-core/src/memory/advanced.mjs"] },
  { id: "task-recovery", label: "Persistent task ledger and controlled recovery", area: "intelligence", integration: "native", sourcePaths: ["max-core/src/storage/task-ledger.mjs"] },
  { id: "self-improvement", label: "Versioned skill proposals, validation and rollback", area: "learning", integration: "native", sourcePaths: ["max-core/src/skills/registry.mjs", "max-core/src/security/autonomy-policy.mjs"] },
  { id: "permissions", label: "Owner approval receipts and task-level tool permissions", area: "security", integration: "native", sourcePaths: ["max-core/src/security/policy.mjs", "max-core/src/security/approval-registry.mjs"] },
  { id: "audit", label: "Persistent action and task audit trail", area: "security", integration: "native", sourcePaths: ["max-core/src/storage/audit.mjs"] },
  { id: "workspace-files", label: "Workspace-bounded file listing, reading, writing and patching", area: "development", integration: "native", sourcePaths: ["max-core/src/tools/workspace/files.mjs", "max-core/src/tools/workspace/security.mjs"] },
  { id: "terminal", label: "Allowlisted shell-free developer command runner", area: "development", integration: "native", sourcePaths: ["max-core/src/tools/terminal/runner.mjs"] },
  { id: "browser-cdp", label: "Local Chrome/Chromium control through DevTools Protocol", area: "computer-use", integration: "native", sourcePaths: ["max-core/src/tools/browser/cdp.mjs", "max-core/src/tools/browser/tools.mjs"] },
  { id: "web-research", label: "Read-only public-web search and bounded page extraction with private-network protections", area: "research", integration: "native", sourcePaths: ["max-core/src/tools/web/research.mjs"] },
  { id: "dashboard", label: "Local authenticated MAX dashboard", area: "interface", integration: "native", sourcePaths: ["max-ui/index.html", "max-ui/app.js", "max-ui/styles.css"] },
  { id: "api", label: "Authenticated loopback API", area: "interface", integration: "native", sourcePaths: ["max-core/src/api/server.mjs"] },
  { id: "voice-calling", label: "Voice and telephony adapters", area: "communications", integration: "planned", sourcePaths: ["max-core/src/voice/telephony.mjs"] },
  { id: "messaging-channels", label: "Messaging channels and gateway adapters", area: "communications", integration: "planned", sourcePaths: ["max-core/src/channels/gateway.mjs"] },
  { id: "speech", label: "Speech transcription and text-to-speech adapters", area: "communications", integration: "planned", sourcePaths: ["max-core/src/voice/speech.mjs"] },
  { id: "scheduling", label: "Persistent timezone-aware cron schedules for read-only agent tasks", area: "automation", integration: "native", sourcePaths: ["max-core/src/automation/scheduler.mjs"] },
  { id: "telegram-messaging", label: "Allowlisted Telegram outbound messages through one-use owner approvals", area: "communications", integration: "native", sourcePaths: ["max-core/src/channels/telegram.mjs"] },
]);

export function listCapabilities({ area } = {}) {
  return CAPABILITIES.filter((item) => !area || item.area === area)
    .map((item) => ({ ...item, owner: "max", sourcePaths: [...item.sourcePaths] }));
}
export function getCapability(id) {
  const item = CAPABILITIES.find((entry) => entry.id === id);
  return item ? { ...item, owner: "max", sourcePaths: [...item.sourcePaths] } : null;
}
export function capabilityOwners() { return ["max"]; }
export async function inspectCapabilities(filters = {}) {
  return Promise.all(listCapabilities(filters).map(async (item) => {
    const checks = await Promise.all(item.sourcePaths.map(async (relativePath) => {
      try { await access(path.join(ROOT, relativePath)); return { path: relativePath, present: true }; }
      catch { return { path: relativePath, present: false }; }
    }));
    const planned = item.integration === "planned";
    return {
      ...item,
      available: !planned && checks.every((check) => check.present),
      status: planned ? "planned" : checks.every((check) => check.present) ? "available" : "missing",
      missingPaths: checks.filter((check) => !check.present).map((check) => check.path)
    };
  }));
}
