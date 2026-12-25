import path from "node:path";
import { ApprovalRegistry } from "../security/approval-registry.mjs";
import { createAuditLogger } from "../storage/audit.mjs";
import { createMemoryStore } from "../memory/store.mjs";
import { createAdvancedMemory } from "../memory/advanced.mjs";
import { MaxOrchestrator } from "../agent/orchestrator.mjs";
import { MaxAgentCoordinator } from "../agent/coordinator.mjs";
import { TaskLedger } from "../storage/task-ledger.mjs";
import { SkillsRegistry } from "../skills/registry.mjs";
import { MaxToolRegistry } from "../tools/registry.mjs";
import { inspectCapabilities } from "../capabilities/catalog.mjs";
import { listAgentRoles } from "../agent/roster.mjs";
import { registerWorkspaceTools } from "../tools/workspace/files.mjs";
import { registerTerminalTool } from "../tools/terminal/runner.mjs";
import { registerMemoryTools } from "../tools/memory/tools.mjs";
import { registerBrowserTools } from "../tools/browser/tools.mjs";
import { registerWebTools } from "../tools/web/research.mjs";
import { MaxScheduler } from "../automation/scheduler.mjs";
import { registerTelegramTools } from "../channels/telegram.mjs";

export async function createMaxRuntime({ root, config } = {}) {
  if (!root || !config) throw new TypeError("MAX runtime factory requires root and config.");
  const dataRoot = path.join(root, ".max-data");
  const approvals = new ApprovalRegistry();
  const audit = createAuditLogger(
    process.env.MAX_AUDIT_PATH ? path.resolve(root, process.env.MAX_AUDIT_PATH) : path.join(dataRoot, "audit.jsonl")
  );
  const memoryStore = createMemoryStore({
    filePath: path.join(dataRoot, "memory.jsonl"),
    memoryDir: path.join(dataRoot, "memories"),
    allowSensitiveFacts: config.memory?.allowSensitiveFacts === true,
    retentionDays: config.memory?.retentionDays ?? 365,
    memoryCharLimit: config.memory?.memoryCharLimit ?? 2200,
    userCharLimit: config.memory?.userCharLimit ?? 1375
  });
  await memoryStore.load();
  const memory = createAdvancedMemory({ store: memoryStore });
  const toolRegistry = new MaxToolRegistry({
    approvals, audit,
    maxConcurrent: config.tools?.maxConcurrent ?? 4,
    defaultTimeoutMs: config.tools?.defaultTimeoutMs ?? 30_000
  });

  await registerWorkspaceTools({ registry: toolRegistry, config, root, audit });
  await registerTerminalTool({ registry: toolRegistry, config, root, audit });
  registerMemoryTools({ registry: toolRegistry, memory });
  registerBrowserTools({ registry: toolRegistry, config });
  registerWebTools({ registry: toolRegistry, config });
  registerTelegramTools({ registry: toolRegistry, config });

  toolRegistry.register({
    id: "max.capabilities.list",
    description: "List the selected and native capabilities of the universal MAX agent.",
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
    config, approvals, audit, memory, toolRegistry
  });
  const scheduler = new MaxScheduler({
    filePath: path.join(dataRoot, "schedules.json"),
    orchestrator,
    audit,
    timezone: config.max?.timezone ?? "UTC",
    intervalMs: config.scheduler?.intervalMs ?? 10_000
  });
  await scheduler.load();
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
  return {
    approvals, audit, memory, memoryStore, toolRegistry,
    orchestrator, coordinator, ledger, skills, scheduler
  };
}
