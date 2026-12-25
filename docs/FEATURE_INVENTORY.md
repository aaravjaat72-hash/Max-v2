# MAX feature inventory

This file separates implemented MAX code from planned work. A source reference or an upstream feature description is not proof of a live MAX integration.

## Implemented in the universal MAX codebase

| Feature | Canonical implementation | Current boundary |
|---|---|---|
| Single agent loop | `max-core/src/agent/loop.mjs` | One provider/model per attempt; bounded turns and tool calls |
| Task orchestration | `max-core/src/agent/orchestrator.mjs` | Task validation, concurrency, read-only provider fallback and status |
| Specialist roles | `max-core/src/agent/roster.mjs` | Planner, researcher, coder, browser, vision, voice, DevOps and auditor assignments |
| Child-task coordination | `max-core/src/agent/coordinator.mjs` | Bounded concurrency and ordered results |
| Provider routing | `max-core/src/providers/router.mjs` | OpenAI-compatible providers and local base URLs |
| Curated memory | `max-core/src/memory/store.mjs`, `advanced.mjs` | MEMORY.md, USER.md, scope, provenance, model-sharing, recall, export and owner deletion |
| Browser control | `max-core/src/tools/browser/` | Local CDP tabs, snapshot, HTTP(S) navigation, limited click and text input |
| Public web research | `max-core/src/tools/web/research.mjs` | DuckDuckGo search, bounded HTML/JSON/text extraction, redirect and private-network checks |
| Scheduled automation | `max-core/src/automation/scheduler.mjs` | Persistent five-field cron, IANA time zones, owner pause/resume/delete and read-only runs |
| Telegram outbound | `max-core/src/channels/telegram.mjs` | Allowlisted numeric chat IDs, task-target binding and one-use owner approval |
| Workspace tools | `max-core/src/tools/workspace/` | Safe listing, read, atomic write and exact patch |
| Terminal | `max-core/src/tools/terminal/runner.mjs` | Fixed executable allowlist, no shell and bounded output |
| Tool registry | `max-core/src/tools/registry.mjs` | JSON-schema subset validation, effect ceilings, approval, timeout and audit |
| Planning | `max-core/src/planning/planner.mjs` | Validate and execute dependency-aware plans |
| Task recovery | `max-core/src/storage/task-ledger.mjs` | Durable statuses, recovery list and owner-controlled retry |
| Skill governance | `max-core/src/skills/registry.mjs` | Proposals, validation, versioning, promotion and rollback |
| Action security | `max-core/src/security/` | Task effect validation and single-use owner receipts |
| Audit | `max-core/src/storage/audit.mjs` | Local audit events |
| API and dashboard | `max-core/src/api/server.mjs`, `max-ui/` | Authenticated loopback interface |

## Source selection

| Area | Source basis | MAX treatment |
|---|---|---|
| Curated memory | Kunomax memory store and memory-tool workflow | Selected as the base; redesigned into one MAX store and API |
| Browser control | Aurotrone browser/CDP approach | Adapted as one local CDP adapter; no second browser agent |
| Agent loop, routing and tools | Both projects had overlapping implementations | One MAX-native loop/router/registry replaces duplicate stacks |
| Planning and specialist coordination | MAX design and prior MAX core | Kept as one bounded task graph/coordinator |
| Skills and autonomy | MAX design, informed by upstream skill governance | One versioned MAX skill registry and security policy |
| API/dashboard | MAX project | One user-facing runtime |

## Planned, not yet implemented

| Capability | State |
|---|---|
| Real phone/telephony calling adapters | Planned |
| Messaging channels and gateway integrations | Planned |
| Speech transcription and text-to-speech | Planned |
| Full desktop/device-control integration | Planned |
| Image/audio/video generation and media pipelines | Planned |

Do not infer these capabilities are usable from their appearance in the specialist roster or old upstream source inventories.

## Verification status

CI validates syntax, configuration, curation rules and automated tests. That does not replace real provider, browser, telephony or external-service integration tests. Live provider/browser integrations must be tested in an environment where the user has configured the required local browser and provider credentials.
