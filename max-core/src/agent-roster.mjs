const ROLES = Object.freeze([
  { id: "planner", label: "Planner", kind: "general", capabilities: ["planning"], allowedEffects: ["read_only"] },
  { id: "max-hybrid", label: "MAX Hybrid agent", kind: "general", capabilities: ["hybrid-agent", "planning", "memory", "audit"], allowedEffects: ["read_only"] },
  { id: "researcher", label: "Researcher", kind: "research", capabilities: ["browser", "python-agent", "provider-profiles"], allowedEffects: ["read_only"] },
  { id: "coder", label: "Software developer", kind: "coding", capabilities: ["toolsets", "terminal-backends", "plugins"], allowedEffects: ["read_only", "reversible_local_write"] },
  { id: "browser-operator", label: "Browser operator", kind: "research", capabilities: ["browser", "computer-control"], allowedEffects: ["read_only", "reversible_local_write"] },
  { id: "vision-analyst", label: "Vision analyst", kind: "vision", capabilities: ["computer-control", "provider-profiles"], allowedEffects: ["read_only"] },
  { id: "voice-operator", label: "Voice operator", kind: "voice", capabilities: ["voice-calling", "speech", "channels"], allowedEffects: ["read_only", "phone_call", "external_message"] },
  { id: "devops-operator", label: "Server operator", kind: "automation", capabilities: ["terminal-backends", "scheduling", "computer-control"], allowedEffects: ["read_only", "reversible_local_write", "destructive_change", "public_exposure"] },
  { id: "auditor", label: "Verifier and auditor", kind: "reasoning", capabilities: ["audit", "permissions", "memory"], allowedEffects: ["read_only"] }
]);
const ROLE_BY_ID = new Map(ROLES.map((role) => [role.id, role]));
export function listAgentRoles() {
  return ROLES.map((role) => ({ ...role, capabilities: [...role.capabilities], allowedEffects: [...role.allowedEffects] }));
}
export function getAgentRole(id) {
  const role = ROLE_BY_ID.get(String(id ?? ""));
  return role ? { ...role, capabilities: [...role.capabilities], allowedEffects: [...role.allowedEffects] } : null;
}
export function recommendAgentRole(kind) {
  return ({
    general: "planner", reasoning: "auditor", research: "researcher", coding: "coder",
    vision: "vision-analyst", voice: "voice-operator", automation: "devops-operator"
  })[kind] ?? "planner";
}
export function resolveAgentRole(id, kind) {
  const role = getAgentRole(id ?? recommendAgentRole(kind));
  if (!role) throw new TypeError("Unknown MAX agent role: " + id + ".");
  if (role.kind !== kind && role.id !== "planner" && role.id !== "auditor" && role.id !== "browser-operator") {
    throw new TypeError("Agent role " + role.id + " cannot execute task kind " + kind + ".");
  }
  return role;
}
export function buildAgentAssignment({ role, kind = "general", effect = "read_only", prompt } = {}) {
  const selected = resolveAgentRole(role, kind);
  if (!selected.allowedEffects.includes(effect)) throw new Error("Agent role " + selected.id + " is not permitted to perform " + effect + ".");
  if (typeof prompt !== "string" || !prompt.trim() || prompt.length > 100_000) {
    throw new TypeError("Agent assignment prompt must contain 1 to 100000 characters.");
  }
  return { role: selected.id, kind, effect, prompt: prompt.trim(), requiredCapabilities: [...selected.capabilities] };
}
