import { randomUUID } from "node:crypto";
import { normalizeTask } from "../security/policy.mjs";

const MAX_STEPS = 16;
const STEP_ID = /^[a-z0-9][a-z0-9._-]{0,63}$/i;

export function createPlan(input, { maxSteps = MAX_STEPS } = {}) {
  if (!input || typeof input !== "object" || Array.isArray(input)) {
    throw new TypeError("Plan must be a JSON object.");
  }
  const title = typeof input.title === "string" ? input.title.trim() : "";
  const objective = typeof input.objective === "string" ? input.objective.trim() : "";
  if (!title || title.length > 160) throw new TypeError("Plan title must contain 1 to 160 characters.");
  if (!objective || objective.length > 4_000) throw new TypeError("Plan objective must contain 1 to 4000 characters.");
  if (!Array.isArray(input.steps) || input.steps.length < 1 || input.steps.length > maxSteps) {
    throw new RangeError("Plan must contain between 1 and " + maxSteps + " steps.");
  }

  const seen = new Set();
  const steps = input.steps.map((entry, index) => {
    if (!entry || typeof entry !== "object" || Array.isArray(entry)) {
      throw new TypeError("Plan step " + index + " must be an object.");
    }
    const id = typeof entry.id === "string" ? entry.id.trim() : "step-" + (index + 1);
    if (!STEP_ID.test(id) || seen.has(id)) throw new TypeError("Plan step IDs must be unique safe identifiers.");
    seen.add(id);
    const task = normalizeTask({
      taskId: typeof entry.taskId === "string" ? entry.taskId : randomUUID(),
      kind: entry.kind ?? "general",
      effect: entry.effect ?? "read_only",
      prompt: entry.prompt,
      target: entry.target ?? "",
      metadata: {
        ...(entry.metadata && typeof entry.metadata === "object" && !Array.isArray(entry.metadata) ? entry.metadata : {}),
        planStepId: id
      }
    });
    const dependsOn = Array.isArray(entry.dependsOn)
      ? [...new Set(entry.dependsOn.map((value) => String(value).trim()))]
      : [];
    if (dependsOn.length > MAX_STEPS || dependsOn.includes(id)) {
      throw new TypeError("Invalid dependencies for plan step " + id + ".");
    }
    return { id, ...task, dependsOn };
  });

  for (const step of steps) {
    for (const dependency of step.dependsOn) {
      if (!seen.has(dependency)) throw new TypeError("Unknown dependency " + dependency + " in step " + step.id + ".");
    }
  }

  const batches = buildExecutionBatches(steps);
  return {
    planId: typeof input.planId === "string" && input.planId.trim() ? input.planId.trim().slice(0, 128) : randomUUID(),
    title,
    objective,
    createdAt: new Date().toISOString(),
    steps,
    batches
  };
}

export function buildExecutionBatches(steps) {
  if (!Array.isArray(steps) || steps.length === 0) throw new TypeError("At least one plan step is required.");
  const ids = new Set(steps.map((step) => step.id));
  if (ids.size !== steps.length) throw new TypeError("Plan step IDs must be unique.");

  const completed = new Set();
  const pending = new Set(ids);
  const batches = [];
  while (pending.size) {
    const ready = steps
      .filter((step) => pending.has(step.id) && step.dependsOn.every((dependency) => completed.has(dependency)))
      .map((step) => step.id);
    if (!ready.length) throw new TypeError("Plan dependencies contain a cycle.");
    batches.push(ready);
    for (const id of ready) {
      pending.delete(id);
      completed.add(id);
    }
  }
  return batches;
}

export async function executePlan(planInput, coordinator) {
  if (!coordinator || typeof coordinator.executeParallel !== "function") {
    throw new TypeError("Plan execution requires a MAX agent coordinator.");
  }
  const plan = planInput?.batches ? planInput : createPlan(planInput);
  const byId = new Map(plan.steps.map((step) => [step.id, step]));
  const statuses = new Map();
  const results = [];

  for (const batch of plan.batches) {
    const runnable = [];
    const blocked = [];
    for (const id of batch) {
      const step = byId.get(id);
      const failedDependency = step.dependsOn.find((dependency) => statuses.get(dependency)?.status !== "completed");
      if (failedDependency) {
        const result = {
          stepId: id,
          status: "blocked_dependency",
          blockedBy: failedDependency
        };
        statuses.set(id, result);
        blocked.push(result);
      } else {
        runnable.push(step);
      }
    }
    results.push(...blocked);
    if (!runnable.length) continue;

    const parallel = await coordinator.executeParallel({
      parentTaskId: plan.planId,
      tasks: runnable.map((step) => ({
        taskId: step.taskId,
        kind: step.kind,
        effect: step.effect,
        prompt: step.prompt,
        target: step.target,
        approvalId: step.approvalId,
        metadata: { ...step.metadata, planId: plan.planId, planStepId: step.id }
      }))
    });
    for (let index = 0; index < runnable.length; index += 1) {
      const step = runnable[index];
      const result = { stepId: step.id, ...(parallel.results?.[index] ?? { status: parallel.status }) };
      statuses.set(step.id, result);
      results.push(result);
    }
  }

  const completed = results.filter((result) => result.status === "completed").length;
  const blocked = results.filter((result) => result.status === "blocked_dependency").length;
  const failed = results.length - completed - blocked;
  return {
    status: failed === 0 && blocked === 0 ? "completed" : completed > 0 ? "partial" : "failed",
    planId: plan.planId,
    total: plan.steps.length,
    completed,
    failed,
    blocked,
    results
  };
}
