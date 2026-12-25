# MAX v2 — Complete Feature Inventory

This inventory separates three facts:

1. **Source included** means the complete relevant upstream source directory is present inside MAX.
2. **MAX layer** means MAX has an owner-managed route, adapter, capability record, CLI or API for the capability.
3. **Live verified** means a real integration was executed successfully. A source directory or CI syntax test alone is not a live integration test.

The full upstream source trees are preserved under `modules/aurotrone/` and `modules/kunomax/`. Their original manifests, tests, assets and internal project structure are retained.

MAX is a complete agent of its own. Its Hybrid mode composes the two native agents' work into one response for read-only tasks; MAX also retains direct single-engine routes for actions that must not be duplicated.

## Complete upstream source trees

| Source project | Incorporated path | Locked upstream commit | Imported path count |
|---|---|---|---:|
| Aurotrone | `modules/aurotrone/` | `e54e373e5d374a04a87e9c744180c794ad3aaf7d` | 70,055 |
| Kunomax | `modules/kunomax/` | `5b6a99a7e61dd29825a061f889f1d213870b3c74` | 32,823 |

Counts are imported tracked files and symlinks after excluding private dotenv files. Directory entries are not counted. The exact commit IDs and destination tree hashes are maintained in `UPSTREAMS.lock.json`.

## Aurotrone source coverage

| Feature family | Preserved source locations |
|---|---|
| Agent runtime and tool loop | `src/agents/`, `packages/agent-core/` |
| Gateway, sessions and channels | `src/gateway/`, `src/sessions/`, `src/channels/` |
| CLI, runtime and command system | `aurotrone.mjs`, `src/cli/`, `src/commands/`, `src/runtime.ts` |
| Model/provider integrations | `src/provider-runtime/`, `src/model-catalog/`, `packages/ai/`, `extensions/*provider*/` |
| Browser and computer control | `src/agents/`, `extensions/browser/`, `extensions/cua-computer/` |
| Voice and telephony | `src/talk/`, `src/realtime-transcription/`, `extensions/voice-call/` |
| Memory and context engines | `src/memory/`, `src/context-engine/`, `extensions/active-memory/`, `extensions/memory-core/` |
| Skills and plugins | `src/skills/`, `extensions/`, `packages/plugin-sdk/` |
| MCP and external tools | `src/mcp/`, `packages/plugin-sdk/` |
| Scheduling and workflow automation | `src/cron/`, `src/hooks/`, `src/flows/` |
| Web search and fetch | `src/web-search/`, `src/web-fetch/`, corresponding extensions |
| Media generation and understanding | `src/media/`, `src/media-generation/`, `src/media-understanding/`, image/audio/video extensions |
| Companion apps | `apps/android/`, `apps/ios/`, `apps/macos/`, `apps/linux/`, `apps/shared/` |
| Security, pairing and audit | `src/security/`, `src/secrets/`, `src/pairing/`, `src/audit/` |
| Builds, tests and release tooling | root manifests/lockfiles, `test/`, `scripts/`, `.github/workflows/` |

The extension directory also contains many individual provider and channel integrations. Those extension folders are retained; a provider still needs its supported credentials and configuration before live use.

## Kunomax source coverage

| Feature family | Preserved source locations |
|---|---|
| Python agent runtime | `run_agent.py`, `agent/`, `kunomax_agent/` |
| CLI, TUI and gateway | `cli.py`, `kunomax_cli/`, `ui-tui/`, `tui_gateway/`, `gateway/` |
| Tool registry and toolsets | `tools/`, `toolsets.py`, `model_tools.py` |
| Browser automation | `browser/`, `tools/browser_tool.py`, `tools/browser_cdp_tool.py` |
| Computer and desktop control | `tools/computer_use/`, `tools/computer_use_tool.py`, `tools/desktop_ui.py` |
| Terminal and code execution | `terminal_backends/`, `tools/code_execution_tool.py`, `tools/code_kernel.py` |
| Providers and model profiles | `providers/`, `kunomax_cli/` provider configuration |
| Skills and self-learning | `skills/`, `optional-skills/`, `tools/skill_manager_tool.py`, skill evaluators and guards |
| MCP discovery and tool clients | `tools/mcp/`, `tools/mcp_tool_discovery.py`, `tools/mcp_tool_agent.py` |
| Memory, session persistence and checkpoints | `persistence/`, `tools/memory_tool.py`, `tools/checkpoint_manager.py`, `trajectory_compressor.py` |
| Approvals and safety policy | `approval/`, `tools/approval.py`, `tools/skills_guard.py`, `tools/path_security.py` |
| Delegated agents and task orchestration | `tools/delegate_task_tool.py`, `agent/`, `batch_runner.py` |
| Speech and audio | `speech/`, `tools/tts_tool.py`, streaming TTS and voice helpers |
| Bots, cron and integrations | `bots/`, `cron/`, `tools/cronjob_tools.py`, connectors |
| Web and vision tools | `tools/web_tools.py`, extraction, vision and image-preparation tools |
| Tests, evaluation and assets | `tests/`, `tests-js/`, `evals/`, `assets/`, root manifests/lockfiles |

## MAX-owned integration layer

| Discussed requirement | MAX implementation | Current exposure |
|---|---|---|
| Single parent repository | Root MAX CLI, setup and supervisor; both full source trees in one repo | Implemented |
| Multi-agent coordination | `max-core/src/agent-coordinator.mjs`, `agent-roster.mjs` | Planner, researcher, coder, browser, vision, voice, DevOps and auditor roles; scoped task assignment |
| Native dual-agent hybrid execution | `max-core/src/hybrid-engine.mjs`, `router.mjs`, `orchestrator.mjs` | Runs both complete agents on the same read-only request and synthesizes one MAX answer; explicitly reports partial failure |
| Planning intelligence | `max-core/src/planner.mjs` | Plan validation and execution; autonomous natural-language plan generation is not yet claimed |
| Model routing | `max-core/src/router.mjs` | Task-kind routes and bounded read-only fallback |
| Advanced memory | `max-core/src/memory-store.mjs`, `advanced-memory.mjs` | User/project/session/episodic/procedural scopes, provenance, lexical relevance + freshness ordering, untrusted context builder, search/export/delete |
| Task resumption | `max-core/src/task-ledger.mjs` | Durable task states, recoverable listing and owner-gated resume |
| Self-improving skills | `max-core/src/skills-registry.mjs` | Proposals, validation, version promotion and rollback |
| Autonomy and approvals | `max-core/src/autonomy-policy.mjs`, `approval-registry.mjs`, `policy.mjs` | Owner gates for protected actions |
| Audit | `max-core/src/audit.mjs` | Local audit records for tasks, plans, tools, memory and protected actions |
| Tool registry | `max-core/src/tool-registry.mjs` | Namespaced built-in handlers, input validation, bounded concurrency/timeouts, approval gates and audit events; generated code is not auto-executed |
| Capability discovery | `max-core/src/capability-catalog.mjs` | Dashboard, CLI and API inventory |
| Local native source integration | `max-core/src/native-runtime.mjs` | MAX-controlled local process adapters to preserved native entrypoints |
| Authenticated API | `max-core/src/server.mjs` | Loopback-only routes for tasks, plans, skills, memory, approvals, specialist roles, capability readiness and MAX tools |
| Single user interface | `max-ui/` | Local dashboard for assistant, planner, tasks, memory, skills, capabilities, specialist roster and MAX tools |
| Install/start/doctor | `max.mjs`, `package.json` | One MAX-managed entrypoint |
| Source integrity | `scripts/import-sources.sh`, `scripts/check-source-lock.mjs` | Path-count and destination-tree checks |

## How native capabilities are exposed

MAX keeps upstream code intact. The root MAX layer routes work into the appropriate native project entrypoint and keeps the runtime local to the MAX installation. This is required because the original source projects use different language runtimes and package systems. It is not a remote service dependency and does not require separately deployed source repositories.

Some upstream capabilities are already accessible via the root MAX CLI's native command passthrough; others are listed in the capability inventory and remain available inside the preserved source tree until a dedicated MAX workflow is added. The dashboard is not a claim that every upstream extension has already been surfaced as a MAX-native button.

## Verification boundary

The MAX CI workflow checks MAX JavaScript and shell syntax, dashboard script syntax, config JSON, locked source-path counts/tree hashes, MAX core unit tests, local server startup, dashboard delivery and authenticated local API smoke tests. Full upstream builds and end-to-end tests must still be run with their language runtimes, optional system packages, provider configuration and platform-specific dependencies.

Live browser/computer operations, calls, messaging channels, mobile companion apps and model-provider sessions are not claimed as tested by source presence or MAX core CI alone.
