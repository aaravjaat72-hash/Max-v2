const CAPABILITIES = Object.freeze([
  { id: "planning", label: "Task planning", owner: "max", area: "intelligence", integration: "native", sourcePaths: ["max-core/src/planner.mjs"] },
  { id: "multi-agent", label: "Multi-agent coordination", owner: "max", area: "intelligence", integration: "native", sourcePaths: ["max-core/src/agent-coordinator.mjs"] },
  { id: "model-routing", label: "Model and provider routing", owner: "max", area: "intelligence", integration: "native", sourcePaths: ["max-core/src/router.mjs"] },
  { id: "memory", label: "Advanced local memory", owner: "max", area: "intelligence", integration: "native", sourcePaths: ["max-core/src/memory-store.mjs"] },
  { id: "task-resumption", label: "Task ledger and recovery", owner: "max", area: "intelligence", integration: "native", sourcePaths: ["max-core/src/task-ledger.mjs"] },
  { id: "self-improvement", label: "Versioned skill improvement", owner: "max", area: "intelligence", integration: "native", sourcePaths: ["max-core/src/skills-registry.mjs"] },
  { id: "permissions", label: "Approval and autonomy policy", owner: "max", area: "security", integration: "native", sourcePaths: ["max-core/src/policy.mjs", "max-core/src/approval-registry.mjs"] },
  { id: "audit", label: "Audit trail", owner: "max", area: "security", integration: "native", sourcePaths: ["max-core/src/audit.mjs"] },
  { id: "browser", label: "Browser automation", owner: "aurotrone", area: "computer-use", integration: "native-cli", sourcePaths: ["modules/aurotrone/src/browser", "modules/aurotrone/src/agents"] },
  { id: "computer-control", label: "Computer and device control", owner: "aurotrone", area: "computer-use", integration: "native-cli", sourcePaths: ["modules/aurotrone/src/agents", "modules/aurotrone/src/gateway"] },
  { id: "channels", label: "Messaging channels and gateway", owner: "aurotrone", area: "communications", integration: "native-cli", sourcePaths: ["modules/aurotrone/src/channels", "modules/aurotrone/src/gateway"] },
  { id: "voice-calling", label: "Voice call integration", owner: "aurotrone", area: "communications", integration: "native-extension", sourcePaths: ["modules/aurotrone/extensions/voice-call"] },
  { id: "scheduling", label: "Scheduling and automation", owner: "aurotrone", area: "automation", integration: "native-cli", sourcePaths: ["modules/aurotrone/src/cron", "modules/aurotrone/src/commands"] },
  { id: "plugins", label: "Plugins and extensions", owner: "aurotrone", area: "extensions", integration: "native", sourcePaths: ["modules/aurotrone/extensions", "modules/aurotrone/packages/plugin-sdk"] },
  { id: "python-agent", label: "Python agent runtime", owner: "kunomax", area: "agents", integration: "native-cli", sourcePaths: ["modules/kunomax/run_agent.py", "modules/kunomax/agent"] },
  { id: "toolsets", label: "Tool registry and toolsets", owner: "kunomax", area: "tools", integration: "native", sourcePaths: ["modules/kunomax/tools", "modules/kunomax/toolsets.py"] },
  { id: "skill-learning", label: "Skill authoring and learning", owner: "kunomax", area: "learning", integration: "native", sourcePaths: ["modules/kunomax/skills", "modules/kunomax/optional-skills"] },
  { id: "terminal-backends", label: "Terminal and execution backends", owner: "kunomax", area: "development", integration: "native", sourcePaths: ["modules/kunomax/terminal_backends"] },
  { id: "provider-profiles", label: "Provider profiles and fallback", owner: "kunomax", area: "models", integration: "native", sourcePaths: ["modules/kunomax/providers"] },
  { id: "speech", label: "Speech and transcription", owner: "kunomax", area: "communications", integration: "native", sourcePaths: ["modules/kunomax/speech"] }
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
