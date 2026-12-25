import path from "node:path";
import { ApprovalRegistry } from "./approval-registry.mjs";
import { createAuditLogger } from "./audit.mjs";
import { createMemoryStore } from "./memory-store.mjs";
import { createAdvancedMemory } from "./advanced-memory.mjs";
import { MaxOrchestrator } from "./orchestrator.mjs";
import { MaxAgentCoordinator } from "./agent-coordinator.mjs";
import { TaskLedger } from "./task-ledger.mjs";
import { SkillsRegistry } from "./skills-registry.mjs";
import { MaxToolRegistry } from "./tool-registry.mjs";
import { inspectCapabilities } from "./capability-catalog.mjs";
import { listAgentRoles } from "./agent-roster.mjs";
import { registerNativeTools } from "./native-tools.mjs";

export async function createMaxRuntime({ root, config } = {}) {
  if (!root || !config) throw new TypeError("MAX runtime factory requires root and config.");
  const dataRoot = path.join(root, ".max-data");
  const approvals = new ApprovalRegistry();
  const audit = createAuditLogger(
    process.env.MAX_AUDIT_PATH ? path.resolve(root, process.env.MAX_AUDIT_PATH) : path.join(dataRoot, "audit.jsonl")
  );
  const memory = createMemoryStore({
    filePath: path.join(dataRoot, "memory.jsonl"),
    memoryDir: path.join(dataRoot, "memories"),
    allowSensitiveFacts: config.memory?.allowSensitiveFacts === true,
    retentionDays: config.memory?.retentionDays ?? 365,
    memoryCharLimit: config.memory?.memoryCharLimit ?? 2200,
    userCharLimit: config.memory?.userCharLimit ?? 1375
  });
  await memory.load();
  const advancedMemory = createAdvancedMemory({ store: memory });
  const toolRegistry = new MaxToolRegistry({
    approvals, audit,
    maxConcurrent: config.tools?.maxConcurrent ?? 4,
    defaultTimeoutMs: config.tools?.defaultTimeoutMs ?? 30_000
  });
  await registerNativeTools({ registry: toolRegistry, config, root, memory: advancedMemory, audit });
  toolRegistry.register({
    id: "max.capabilities.list",
    description: "List MAX's selected and native capabilities.",
    effect: "read_only",
    parameters: { type: "object", properties: {}, additionalProperties: false },
    handler: async () => inspectCapabilities()
  });
  toolRegistry.register({
    id: "max.agents.list",
    description: "List MAX's internal specialist roles and permissions.",
    effect: "read_only",
    parameters: { type: "object", properties: {}, additionalProperties: false },
    handler: async () => listAgentRoles()
  });
  const orchestrator = new MaxOrchestrator({
    config, approvals, audit, memory: advancedMemory, toolRegistry
  });
  const coordinator = new MaxAgentCoordinator({
    orchestrator,
    maxChildAgents: config.budgets?.maxChildAgents ?? 4,
    maxConcurrentTasks: config.runtime?.maxConcurrentTasks ?? 3
  });
  const ledger = new TaskLedger({
    filePath: path.join(dataRoot, "task-ledger.jsonl"),
    maxEntries: config.budgets?.maxLedgerEntries ?? 5000
  });
  await ledger.load();
  const skills = new SkillsRegistry({
    rootPath: path.join(dataRoot, "skills-registry"),
    config
  });
  return { approvals, audit, memory, advancedMemory, toolRegistry, orchestrator, coordinator, ledger, skills };
}
