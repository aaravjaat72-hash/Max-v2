import { access } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");

const CAPABILITIES = Object.freeze([
  { id: "planning", label: "Dependency-aware task planning", owner: "max", area: "intelligence", integration: "native", sourcePaths: ["max-core/src/planner.mjs"] },
  { id: "multi-agent", label: "Bounded multi-agent coordination", owner: "max", area: "intelligence", integration: "native", sourcePaths: ["max-core/src/agent-coordinator.mjs", "max-core/src/agent-roster.mjs"] },
  { id: "hybrid-agent", label: "Unified Kunomax + Aurotrone execution with MAX synthesis", owner: "max", area: "intelligence", integration: "native", sourcePaths: ["max-core/src/hybrid-engine.mjs", "max-core/src/router.mjs", "max-core/src/orchestrator.mjs"] },
  { id: "specialist-agents", label: "Planner, researcher, coder, browser, vision, voice and DevOps roles", owner: "max", area: "agents", integration: "native", sourcePaths: ["max-core/src/agent-roster.mjs"] },
  { id: "tool-registry", label: "Validated and approval-aware native tool registry", owner: "max", area: "tools", integration: "native", sourcePaths: ["max-core/src/tool-registry.mjs"] },
  { id: "model-routing", label: "Task-based model routing and transient fallback", owner: "max", area: "intelligence", integration: "native", sourcePaths: ["max-core/src/router.mjs", "max-core/src/orchestrator.mjs"] },
  { id: "memory", label: "Scoped and relevance-ranked memory with provenance and retention", owner: "max", area: "intelligence", integration: "native", sourcePaths: ["max-core/src/memory-store.mjs", "max-core/src/advanced-memory.mjs"] },
  { id: "task-resumption", label: "Persistent task ledger and recovery", owner: "max", area: "intelligence", integration: "native", sourcePaths: ["max-core/src/task-ledger.mjs"] },
  { id: "self-improvement", label: "Versioned skill proposals, validation and rollback", owner: "max", area: "learning", integration: "native", sourcePaths: ["max-core/src/skills-registry.mjs", "max-core/src/autonomy-policy.mjs"] },
  { id: "permissions", label: "Owner approval and autonomy policy", owner: "max", area: "security", integration: "native", sourcePaths: ["max-core/src/policy.mjs", "max-core/src/approval-registry.mjs"] },
  { id: "audit", label: "Task and action audit trail", owner: "max", area: "security", integration: "native", sourcePaths: ["max-core/src/audit.mjs"] },
  { id: "browser", label: "Browser automation and browser extension", owner: "aurotrone", area: "computer-use", integration: "native-cli", sourcePaths: ["modules/aurotrone/extensions/browser", "modules/aurotrone/src/agents"] },
  { id: "computer-control", label: "Computer and device control", owner: "aurotrone", area: "computer-use", integration: "native-extension", sourcePaths: ["modules/aurotrone/extensions/cua-computer", "modules/aurotrone/extensions/device-pair"] },
  { id: "channels", label: "Messaging channels and gateway", owner: "aurotrone", area: "communications", integration: "native-cli", sourcePaths: ["modules/aurotrone/src/channels", "modules/aurotrone/src/gateway"] },
  { id: "voice-calling", label: "Voice call and telephony adapters", owner: "aurotrone", area: "communications", integration: "native-extension", sourcePaths: ["modules/aurotrone/extensions/voice-call"] },
  { id: "speech", label: "Speech, transcription and TTS", owner: "kunomax", area: "communications", integration: "native", sourcePaths: ["modules/kunomax/speech"] },
  { id: "scheduling", label: "Scheduling, cron and automation", owner: "aurotrone", area: "automation", integration: "native-cli", sourcePaths: ["modules/aurotrone/src/cron", "modules/aurotrone/src/commands"] },
  { id: "plugins", label: "Plugins, extensions and plugin SDK", owner: "aurotrone", area: "extensions", integration: "native", sourcePaths: ["modules/aurotrone/extensions", "modules/aurotrone/packages/plugin-sdk"] },
  { id: "python-agent", label: "Kunomax Python agent runtime", owner: "kunomax", area: "agents", integration: "native-cli", sourcePaths: ["modules/kunomax/run_agent.py", "modules/kunomax/agent"] },
  { id: "toolsets", label: "Tool registry, toolsets and utilities", owner: "kunomax", area: "tools", integration: "native", sourcePaths: ["modules/kunomax/tools", "modules/kunomax/toolsets.py"] },
  { id: "skill-learning", label: "Skill authoring and skill library", owner: "kunomax", area: "learning", integration: "native", sourcePaths: ["modules/kunomax/skills", "modules/kunomax/optional-skills"] },
  { id: "terminal-backends", label: "Terminal, Docker and remote execution backends", owner: "kunomax", area: "development", integration: "native", sourcePaths: ["modules/kunomax/terminal_backends"] },
  { id: "software-development", label: "Coding agents and developer workflows", owner: "aurotrone", area: "development", integration: "native-cli", sourcePaths: ["modules/aurotrone/extensions/codex", "modules/aurotrone/extensions/opencode", "modules/aurotrone/src/commands"] },
  { id: "web-research", label: "Web search, deep research and extraction", owner: "aurotrone", area: "research", integration: "native-extension", sourcePaths: ["modules/aurotrone/extensions/deep-research", "modules/aurotrone/extensions/tavily", "modules/aurotrone/src/web-search"] },
  { id: "vision-media", label: "Image, audio, video and document understanding", owner: "aurotrone", area: "vision", integration: "native", sourcePaths: ["modules/aurotrone/src/media", "modules/aurotrone/src/media-understanding", "modules/aurotrone/src/image-generation"] },
  { id: "provider-profiles", label: "Model providers and provider profiles", owner: "kunomax", area: "models", integration: "native", sourcePaths: ["modules/kunomax/providers", "modules/aurotrone/extensions/openrouter", "modules/aurotrone/extensions/nvidia"] },
  { id: "server-management", label: "Gateway, server and execution management", owner: "aurotrone", area: "infrastructure", integration: "native-cli", sourcePaths: ["modules/aurotrone/src/gateway", "modules/kunomax/terminal_backends"] }
]);

export function listCapabilities({ owner, area } = {}) {
  return CAPABILITIES.filter((item) =>
    (!owner || item.owner === owner) && (!area || item.area === area)
  ).map((item) => ({ ...item, sourcePaths: [...item.sourcePaths] }));
}

export function getCapability(id) {
  const item = CAPABILITIES.find((entry) => entry.id === id);
  return item ? { ...item, sourcePaths: [...item.sourcePaths] } : null;
}

export function capabilityOwners() {
  return ["max", "aurotrone", "kunomax"];
}

export async function inspectCapabilities(filters = {}) {
  const items = listCapabilities(filters);
  return Promise.all(items.map(async (item) => {
    const checks = await Promise.all(item.sourcePaths.map(async (relativePath) => {
      try {
        await access(path.join(ROOT, relativePath));
        return { path: relativePath, present: true };
      } catch {
        return { path: relativePath, present: false };
      }
    }));
    return {
      ...item,
      available: checks.every((check) => check.present),
      missingPaths: checks.filter((check) => !check.present).map((check) => check.path)
    };
  }));
}
