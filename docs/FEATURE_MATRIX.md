# MAX v2 feature matrix

MAX is one repository and one user-facing project. The complete upstream codebases live directly inside `modules/aurotrone/` and `modules/kunomax/`; MAX-specific orchestration and policy live in `max-core/`.

## Incorporated upstream projects

| Capability family | Included source location | MAX access surface |
|---|---|---|
| Aurotrone CLI, gateway, sessions and channels | `modules/aurotrone/` | `node max.mjs aurotrone ...`, gateway command and module adapter |
| Aurotrone extensions and providers | `modules/aurotrone/extensions/` | Native Aurotrone extension/CLI lifecycle |
| Browser automation | `modules/aurotrone/extensions/browser/` | Native Aurotrone browser extension and CLI |
| Computer/device control | `modules/aurotrone/extensions/cua-computer/`, device extensions | Native Aurotrone extension runtime |
| Voice-call providers | `modules/aurotrone/extensions/voice-call/` | Native voice-call extension; provider credentials and reachable callback endpoints are deployment requirements |
| Aurotrone memory, plugins and SDK | `modules/aurotrone/extensions/`, `packages/`, `src/` | Native extension and package APIs |
| Kunomax Python agent and tools | `modules/kunomax/agent/`, `tools/`, `run_agent.py` | `node max.mjs kunomax ...` and local Python module adapter |
| Kunomax memory and persistence | `modules/kunomax/persistence/`, state and session modules | Native Kunomax runtime |
| Kunomax provider profiles | `modules/kunomax/providers/` | Native provider configuration and MAX model routes |
| Kunomax skills and toolsets | `modules/kunomax/skills/`, `toolsets.py`, `tools/` | Native Kunomax skills/toolsets |
| Terminal, Docker and remote execution backends | `modules/kunomax/terminal_backends/` | Native Kunomax execution configuration |
| Speech and transcription | `modules/kunomax/speech/` | Native Kunomax speech providers |

The imported folders retain upstream manifests, lockfiles, tests, assets, applications, docs, workflows and license notices. The import workflow compares every committed path and fails on unhandled Git submodules rather than silently skipping them.

## MAX-owned capabilities

| Feature | MAX implementation | Current integration |
|---|---|---|
| Unified CLI and setup | `max.mjs`, `package.json` | Available |
| Local module lifecycle and dispatch | `native-runtime.mjs` | Local Node/Python child processes, no remote bridge required |
| Task planning and dependency ordering | `planner.mjs` | Available through `plan`, `plan-run` and API |
| Bounded parallel agents | `agent-coordinator.mjs` | Available through `parallel` and API |
| Model routing and transient fallback | `router.mjs`, `orchestrator.mjs` | Available when routes are configured |
| Local memory with provenance/retention | `memory-store.mjs` | Available through CLI/API |
| Task ledger and resumable checkpoints | `task-ledger.mjs` | Available through API and task listing |
| Owner approvals and action policy | `approval-registry.mjs`, `policy.mjs`, `autonomy-policy.mjs` | Available; external effects remain approval-gated |
| Versioned skill proposals and rollback | `skills-registry.mjs` | Available; low-risk auto-promotion requires passing checks |
| Capability inventory/readiness | `capability-catalog.mjs` | Available through CLI/API |
| Audit events | `audit.mjs` | Available |

## Planned or deployment-dependent work

- A single visual MAX interface and unified configuration editor.
- Full shared semantic/hybrid memory across both upstream stores.
- A sandboxed generated-tool execution system with resource limits and rollback.
- Deeper per-capability adapters so browser, desktop, coding, server and voice actions can be invoked through MAX-specific contracts rather than native pass-through commands.
- Voice calling requires an eligible external telephony provider, credentials, and public callback/webhook reachability; source code alone cannot provision a phone number or provider account.
- Live browser/computer operations and server administration require the relevant local permissions, drivers, credentials and installed dependencies.

MAX must not silently train/fine-tune models, alter protected system/security configuration, or execute external/destructive side effects without explicit owner approval.
