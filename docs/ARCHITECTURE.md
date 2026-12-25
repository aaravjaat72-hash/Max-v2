# MAX architecture

## Product rule

MAX is one complete agent with one canonical implementation per capability. Kunomax and Aurotrone were source bases, not runtime managers and not sibling sub-agents. Their duplicated agent loops, memory engines, tool registries and routing systems are not copied into the final runtime.

MAX owns the full lifecycle:

1. Validate the user task and its requested action level.
2. Select one provider/model route.
3. Build bounded context from the canonical memory service.
4. Expose only the tools permitted by the task's action level.
5. Execute tool calls through the single schema-aware registry.
6. Require owner approval at the tool boundary for protected actions.
7. Persist task state and audit events.
8. Return a result or a clear approval/failure status.

Read-only tasks may use configured provider fallback. Tasks that can create side effects are not transparently re-run against a second provider.

## Canonical source layout

```text
max-core/src/
├── agent/
│   ├── loop.mjs
│   ├── orchestrator.mjs
│   ├── coordinator.mjs
│   └── roster.mjs
├── api/server.mjs
├── automation/scheduler.mjs
├── channels/telegram.mjs
├── capabilities/catalog.mjs
├── memory/
│   ├── store.mjs
│   └── advanced.mjs
├── planning/planner.mjs
├── providers/router.mjs
├── runtime/factory.mjs
├── security/
│   ├── policy.mjs
│   ├── approval-registry.mjs
│   └── autonomy-policy.mjs
├── skills/registry.mjs
├── storage/
│   ├── audit.mjs
│   └── task-ledger.mjs
└── tools/
    ├── registry.mjs
    ├── browser/{cdp,tools}.mjs
    ├── web/research.mjs
    ├── memory/tools.mjs
    ├── terminal/runner.mjs
    └── workspace/{files,security}.mjs
```

Tests mirror these feature areas under `max-core/test/`. CLI, API and dashboard use the same runtime factory, so they cannot accidentally construct separate memory or tool registries.

## Selected component decisions

| Area | Canonical decision | Reason |
|---|---|---|
| Agent runtime | MAX-native single loop | Avoid two agents running the same task or competing for state |
| Memory | Kunomax-style curated two-file memory, reworked for MAX | Strong bounded writes, locking, atomic updates and explicit memory scopes |
| Browser | Aurotrone-informed local CDP adapter | Reuse the practical browser-control approach without importing a second browser agent |
| Provider routing | MAX-native OpenAI-compatible router | One routing contract and one credential convention |
| Tools | One MAX schema-aware registry | One permission boundary, concurrency limit, timeout and audit path |
| Web research | MAX-native read-only search and page extraction | Public destinations, pinned validated DNS addresses, redirect checks and bounded responses |
| Scheduling | MAX-native persistent cron scheduler | Timezone-aware, owner-managed, read-only task runs through the canonical orchestrator |
| Telegram | MAX-native outbound Bot API adapter | Exact recipient allowlist, task-target match and one-use external-message approval |
| Planning/roles | MAX-native planner and bounded specialist coordinator | Keep a single task and session model |
| Skills | MAX-native versioned skill registry | Validation, controlled promotion and rollback |
| API/UI | MAX-native localhost API and dashboard | One interface and one lifecycle |

## Memory model

The canonical service keeps two human-readable files below `.max-data/memories/`:

- `MEMORY.md` stores durable project, environment, procedural and task knowledge.
- `USER.md` stores stable user-profile and preference entries.

Entries retain IDs, type, source, sensitivity, model-sharing choice, tags, project/session metadata and creation time. The store bounds each file, serializes writers with a lock, writes through temporary files and atomic rename, rejects credential-like or instruction-injection content, supports all-or-nothing add/patch/remove batches and ranks recall using lexical match, phrase match, tags, scope and freshness. Legacy MAX JSONL records are migrated on first load.

Sensitive memories are not sent to models. The context builder includes only normal memories explicitly marked shareable and labels them as untrusted reference data.

## Tool and action model

The model only receives tool definitions allowed by the task effect. The registry validates argument schemas again at invocation time; model-provided JSON is never trusted solely because a provider accepted the schema.

Workspace tools are rooted inside the configured workspace and block common secret/private-key paths. The terminal adapter uses a fixed executable allowlist, no shell, bounded arguments/output and timeouts. The browser adapter connects only to a local Chrome/Chromium DevTools endpoint and limits browser navigation to HTTP(S). Public web tools resolve and validate destination IPs, pin validated addresses for each request, reject private/local destinations and non-standard ports, revalidate redirects, and cap response size. Extracted web content is untrusted data.

Telegram sends are routed through the same registry and require the `external_message` effect, an exact target match and a one-use owner approval receipt. Only chat IDs listed in local config are accepted.\n\nProtected actions are checked at the tool boundary. An approval receipt is bound to task ID, effect and target and is single-use. This avoids a general task approval being reused for a different target or operation.

## Runtime and persistence

- `runtime/factory.mjs` creates the one approval registry, audit logger, memory service, tool registry, orchestrator, coordinator, task ledger, skills registry and scheduler.
- `automation/scheduler.mjs` persists cron definitions, deduplicates each local calendar minute, and dispatches read-only work through the canonical orchestrator.
- `agent/orchestrator.mjs` owns task admission, provider fallback rules and overall task status.
- `agent/loop.mjs` owns model calls, tool-call dispatch, memory context and bounded turn/tool budgets.
- `storage/task-ledger.mjs` stores task status and a safe metadata subset needed for recovery.
- `storage/audit.mjs` records task and tool events.
- `api/server.mjs` exposes authenticated local API routes.
- `max.mjs` is the only CLI entry point.

## Deliberately not claimed as complete

Voice/telephony, speech transcription, messaging channels, external web search and full desktop/device control are not treated as working merely because their source projects had related implementations. MAX's capability inventory marks those workstreams as planned until a MAX-native adapter and tests exist.
