const EFFECTS = new Set([
  "read_only", "reversible_local_write", "external_message", "phone_call",
  "purchase", "publish", "destructive_change", "credential_change", "public_exposure"
]);
const KINDS = new Set([
  "general", "reasoning", "coding", "research", "vision", "voice", "automation"
]);
const APPROVAL_EFFECTS = new Set([
  "external_message", "phone_call", "purchase", "publish",
  "destructive_change", "credential_change", "public_exposure"
]);
const TOOL_EFFECTS_BY_TASK = Object.freeze({
  read_only: ["read_only"],
  reversible_local_write: ["read_only", "reversible_local_write"],
  external_message: ["read_only", "reversible_local_write", "external_message"],
  phone_call: ["read_only", "reversible_local_write", "phone_call"],
  purchase: ["read_only", "reversible_local_write", "purchase"],
  publish: ["read_only", "reversible_local_write", "publish"],
  destructive_change: ["read_only", "reversible_local_write", "destructive_change"],
  credential_change: ["read_only", "reversible_local_write", "credential_change"],
  public_exposure: ["read_only", "reversible_local_write", "public_exposure"]
});

export function normalizeTask(input) {
  if (!input || typeof input !== "object" || Array.isArray(input)) {
    throw new TypeError("Task must be a JSON object.");
  }
  const kind = String(input.kind ?? "general").trim().toLowerCase();
  const effect = String(input.effect ?? "read_only").trim().toLowerCase();
  const prompt = typeof input.prompt === "string" ? input.prompt.trim() : "";
  const taskId = typeof input.taskId === "string" ? input.taskId.trim() : undefined;
  const target = typeof input.target === "string" ? input.target.trim() : "";
  if (!KINDS.has(kind)) throw new TypeError("Unsupported task kind.");
  if (!EFFECTS.has(effect)) throw new TypeError("Unsupported task effect.");
  if (!prompt || prompt.length > 100_000) throw new TypeError("Task prompt must contain 1 to 100000 characters.");
  if (taskId && taskId.length > 128) throw new TypeError("taskId is too long.");
  if (target.length > 2048) throw new TypeError("Task target is too long.");
  const metadata = input.metadata ?? {};
  if (!metadata || typeof metadata !== "object" || Array.isArray(metadata)) throw new TypeError("Task metadata must be a JSON object.");
  return {
    taskId, kind, effect, prompt, target,
    approvalId: typeof input.approvalId === "string" ? input.approvalId : undefined,
    metadata
  };
}

export function requiresApproval(effect) {
  return APPROVAL_EFFECTS.has(effect);
}
export function getPermittedToolEffects(taskEffect = "read_only") {
  return [...(TOOL_EFFECTS_BY_TASK[taskEffect] ?? TOOL_EFFECTS_BY_TASK.read_only)];
}
export function getSupportedTaskKinds() { return [...KINDS]; }
export function getSupportedEffects() { return [...EFFECTS]; }
