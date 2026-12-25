import { requiresApproval } from "./policy.mjs";

const MODES = new Set(["supervised", "balanced", "autonomous"]);
const PROTECTED_CHANGE_TYPES = new Set(["core", "security", "system_prompt", "credentials", "provider_config"]);

export function resolveAutonomyMode(config = {}) {
  const mode = String(config.autonomy?.mode ?? "autonomous").trim().toLowerCase();
  return MODES.has(mode) ? mode : "supervised";
}

export function evaluateAction({ effect = "read_only", changeType = "ordinary", config = {}, ownerAuthorized = false } = {}) {
  const mode = resolveAutonomyMode(config);
  if (PROTECTED_CHANGE_TYPES.has(changeType) && ownerAuthorized !== true) {
    return { allowed: false, approvalRequired: true, mode, reason: "Protected MAX configuration changes require owner authorization." };
  }
  if (requiresApproval(effect)) {
    return { allowed: false, approvalRequired: true, mode, reason: "This action has an external or high-impact side effect and requires explicit owner approval." };
  }
  if (effect === "reversible_local_write" && mode === "supervised" && ownerAuthorized !== true) {
    return { allowed: false, approvalRequired: true, mode, reason: "Supervised autonomy requires approval for local writes." };
  }
  return { allowed: true, approvalRequired: false, mode, reason: "Action is permitted within the configured autonomy mode and execution budgets." };
}

export function canAutoPromoteSkill({ risk = "high", config = {}, validation = {} } = {}) {
  return risk === "low" &&
    config.selfImprovement?.enabled !== false &&
    config.selfImprovement?.autoPromoteLowRisk === true &&
    validation.passed === true &&
    Array.isArray(validation.checks) &&
    validation.checks.length > 0 &&
    validation.checks.every((check) => check && check.status === "passed");
}

export function getAutonomyModes() {
  return [...MODES];
}
