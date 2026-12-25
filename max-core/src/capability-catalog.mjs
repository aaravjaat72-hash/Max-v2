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
  { id: "speech", label: "Speech and transcription", owner: "kunomax", area: "communications", integration: "native", sourcePaths: ["modules/kunomax/speech"] },

  { id: "auro-providers", label: "Large provider and model catalog", owner: "aurotrone", area: "models", integration: "native", sourcePaths: ["modules/aurotrone/src/provider-runtime", "modules/aurotrone/src/model-catalog", "modules/aurotrone/extensions"] },
  { id: "auro-memory", label: "Memory and context engines", owner: "aurotrone", area: "memory", integration: "native", sourcePaths: ["modules/aurotrone/src/memory", "modules/aurotrone/src/context-engine", "modules/aurotrone/extensions/active-memory"] },
  { id: "auro-mcp", label: "MCP clients, tools and server integrations", owner: "aurotrone", area: "tools", integration: "native", sourcePaths: ["modules/aurotrone/src/mcp", "modules/aurotrone/packages/plugin-sdk"] },
  { id: "auro-media", label: "Image, audio, video and media workflows", owner: "aurotrone", area: "media", integration: "native-extension", sourcePaths: ["modules/aurotrone/src/media", "modules/aurotrone/src/media-generation", "modules/aurotrone/src/media-understanding", "modules/aurotrone/extensions/image-generation-core"] },
  { id: "auro-device-apps", label: "Desktop and mobile companion applications", owner: "aurotrone", area: "devices", integration: "native-apps", sourcePaths: ["modules/aurotrone/apps/android", "modules/aurotrone/apps/ios", "modules/aurotrone/apps/macos", "modules/aurotrone/apps/linux"] },
  { id: "auro-security", label: "Pairing, secrets, policy and audit security", owner: "aurotrone", area: "security", integration: "native", sourcePaths: ["modules/aurotrone/src/security", "modules/aurotrone/src/secrets", "modules/aurotrone/src/audit", "modules/aurotrone/src/pairing"] },
  { id: "auro-web", label: "Web search, fetch and research integrations", owner: "aurotrone", area: "research", integration: "native", sourcePaths: ["modules/aurotrone/src/web-search", "modules/aurotrone/src/web-fetch", "modules/aurotrone/extensions/deep-research"] },
  { id: "auro-cron-hooks", label: "Cron, hooks and scheduled workflows", owner: "aurotrone", area: "automation", integration: "native", sourcePaths: ["modules/aurotrone/src/cron", "modules/aurotrone/src/hooks", "modules/aurotrone/src/flows"] },
  { id: "kuno-mcp", label: "MCP tool discovery and remote tool sessions", owner: "kunomax", area: "tools", integration: "native", sourcePaths: ["modules/kunomax/tools/mcp", "modules/kunomax/tools/mcp_tool_discovery.py"] },
  { id: "kuno-delegation", label: "Delegated agents, checkpoints and resumable work", owner: "kunomax", area: "agents", integration: "native", sourcePaths: ["modules/kunomax/tools/delegate_task_tool.py", "modules/kunomax/tools/checkpoint_manager.py", "modules/kunomax/agent"] },
  { id: "kuno-browser-computer", label: "Browser CDP and computer-use workflows", owner: "kunomax", area: "computer-use", integration: "native", sourcePaths: ["modules/kunomax/browser", "modules/kunomax/tools/browser_tool.py", "modules/kunomax/tools/computer_use"] },
  { id: "kuno-memory", label: "Persistent session and memory providers", owner: "kunomax", area: "memory", integration: "native", sourcePaths: ["modules/kunomax/persistence", "modules/kunomax/tools/memory_tool.py", "modules/kunomax/trajectory_compressor.py"] },
  { id: "kuno-approvals", label: "Execution approvals and policy guardrails", owner: "kunomax", area: "security", integration: "native", sourcePaths: ["modules/kunomax/approval", "modules/kunomax/tools/approval.py", "modules/kunomax/tools/skills_guard.py"] },
  { id: "kuno-communications", label: "Bots, gateway and communication connectors", owner: "kunomax", area: "communications", integration: "native", sourcePaths: ["modules/kunomax/bots", "modules/kunomax/gateway", "modules/kunomax/kunomax_cli"] },
  { id: "kuno-automation", label: "Cron jobs and background automation", owner: "kunomax", area: "automation", integration: "native", sourcePaths: ["modules/kunomax/cron", "modules/kunomax/tools/cronjob_tools.py", "modules/kunomax/batch_runner.py"] },
  { id: "kuno-web", label: "Web research, extraction and search tools", owner: "kunomax", area: "research", integration: "native", sourcePaths: ["modules/kunomax/tools/web_tools.py", "modules/kunomax/tools/web_tools_extract.py", "modules/kunomax/tools/vision_tools.py"] },
  { id: "kuno-tui", label: "Terminal UI, gateway and desktop interaction", owner: "kunomax", area: "interface", integration: "native", sourcePaths: ["modules/kunomax/ui-tui", "modules/kunomax/tui_gateway", "modules/kunomax/tools/desktop_ui.py"] }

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
