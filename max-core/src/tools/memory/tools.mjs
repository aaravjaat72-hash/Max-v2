export function registerMemoryTools({ registry, memory } = {}) {
  if (!registry || !memory) throw new TypeError("Memory tools require MAX's registry and canonical memory service.");

  registry.register({
    id: "max.memory.search",
    description: "Search MAX's single curated persistent memory using relevance ranking and optional model-sharing restrictions.",
    effect: "read_only",
    parameters: { type: "object", properties: {
      query: { type: "string", maxLength: 1000 },
      scope: { type: "string", enum: ["user", "project", "session", "episodic", "procedural"] },
      project: { type: "string" },
      sessionId: { type: "string" },
      target: { type: "string", enum: ["memory", "user"] },
      limit: { type: "integer", minimum: 1, maximum: 100 },
      shareWithModelsOnly: { type: "boolean" }
    }, additionalProperties: false },
    handler: async (input) => memory.recall({ ...input, shareWithModelsOnly: true })
  });

  registry.register({
    id: "max.memory.remember",
    description: "Save one durable memory or user-profile fact in MAX's curated memory store. Save only stable, reusable information; never credentials or secrets.",
    effect: "reversible_local_write",
    parameters: { type: "object", properties: {
      scope: { type: "string", enum: ["user", "project", "session", "episodic", "procedural"] },
      content: { type: "string", maxLength: 10000 },
      project: { type: "string" },
      sessionId: { type: "string" },
      source: { type: "string" },
      tags: { type: "array", items: { type: "string" }, maxItems: 20 },
      shareWithModels: { type: "boolean" }
    }, required: ["scope", "content"], additionalProperties: false },
    handler: async (input) => memory.remember({ ...input, source: input.source ?? "max_agent" })
  });

  registry.register({
    id: "max.memory.manage",
    description: "Apply an owner-approved atomic batch of additions, exact patches and removals to the canonical MEMORY.md or USER.md store.",
    effect: "credential_change",
    parameters: { type: "object", properties: {
      target: { type: "string", enum: ["memory", "user"] },
      operations: { type: "array", minItems: 1, maxItems: 32, items: {
        type: "object",
        properties: {
          action: { type: "string", enum: ["add", "patch", "remove"] },
          content: { type: "string", maxLength: 10000 },
          old_text: { type: "string", maxLength: 10000 },
          scope: { type: "string", enum: ["user", "project", "session", "episodic", "procedural"] },
          type: { type: "string", enum: ["user_preference", "project", "decision", "task_result", "note", "skill"] },
          project: { type: "string" },
          sessionId: { type: "string" },
          source: { type: "string" },
          tags: { type: "array", items: { type: "string" }, maxItems: 20 },
          shareWithModels: { type: "boolean" }
        },
        required: ["action"],
        additionalProperties: false
      } }
    }, required: ["target", "operations"], additionalProperties: false },
    handler: async ({ target, operations }) =>
      memory.applyBatch(target, operations, { ownerAuthorized: true })
  });

  registry.register({
    id: "max.memory.export",
    description: "Export curated MAX memory records. Owner approval is required because the export may contain private notes.",
    effect: "credential_change",
    parameters: { type: "object", properties: {
      target: { type: "string", enum: ["memory", "user"] },
      limit: { type: "integer", minimum: 1, maximum: 5000 }
    }, additionalProperties: false },
    handler: async (input) => memory.exportAll(input)
  });

  registry.register({
    id: "max.memory.delete",
    description: "Delete one curated memory record by ID. Owner approval is required and the operation is audited.",
    effect: "credential_change",
    parameters: { type: "object", properties: {
      id: { type: "string", minLength: 1, maxLength: 128 }
    }, required: ["id"], additionalProperties: false },
    handler: async ({ id }) => memory.delete(id, { ownerAuthorized: true })
  });
}
