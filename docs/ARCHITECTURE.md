# MAX v2 — Unified Project Architecture

## Product rule

MAX is one product in one repository. The Aurotrone and Kunomax codebases are incorporated as internal source modules. They are not external services, separately deployed products, or independently managed agents that MAX merely calls over remote HTTP.

The goal is to make the capabilities of both projects available through one MAX identity, one setup flow, one configuration surface, one task/session model, one permissions policy and one release process.

## Incorporated source modules

### Aurotrone source module

The complete upstream source is retained under `modules/aurotrone/`, including its TypeScript/Node.js application, gateway, agent core, AI/provider packages, plugin SDK, extensions, channels, apps, tests, build files, assets, workflows, docs and notices.

MAX will reuse its native implementations for gateway/channel lifecycle, agent execution, provider and plugin integration, browser/computer control, scheduling, device integrations, memory extensions and voice-call integration.

### Kunomax source module

The complete upstream source is retained under `modules/kunomax/`, including its Python agent runtime, Node workspace tooling, providers, tools, plugins, skills, browser/computer-use code, persistence, terminal backends, speech, tests, docs, assets, workflows and notices.

MAX will reuse its native implementations for Python agent tasks, tool registry/dispatch, skill authoring and improvement, provider profiles, memory-provider workflows, delegation, resumable execution and local/remote execution backends.

## MAX application layer

MAX owns the unified product surface:

1. Request intake, conversation identity and reply/context resolution.
2. Planning, task decomposition and multi-agent coordination.
3. Model/provider selection by task type, quality, latency, availability and configured budget.
4. Capability discovery and selection across both incorporated codebases.
5. A shared task/session identity, trace IDs and resumable checkpoints.
6. Unified permissions, approval receipts and owner controls.
7. Shared memory policy, provenance, retention and export/deletion.
8. Unified audit events, diagnostics and health reporting.
9. A single CLI/API and user-facing interface.
10. One setup, update, backup and deployment experience.

MAX-specific features are implemented in MAX-owned source folders and integrated with the existing native APIs of the incorporated modules.

## One project, multiple native languages

Aurotrone uses TypeScript/Node.js and Kunomax uses Python plus Node tooling. They cannot safely be flattened into one source language without rewriting large parts of both projects.

MAX therefore preserves each module's own source layout, manifest, lockfile and tests. A root-level MAX supervisor owns setup, startup, health, shutdown, configuration and inter-module communication. Any local worker process is an internal implementation detail managed by MAX; users should not need to configure or operate two independent products.

The project must not introduce remote bridge URLs as a prerequisite for normal local operation. Internal adapters should use the narrowest reliable native interface available. Where a process boundary is required by the language runtimes, use authenticated local IPC/loopback transport with bounded payloads and explicit capability grants.

## Overlapping capabilities

Both codebases contain agent loops, tool dispatch, providers, memory, browser control, delegation and approval logic. MAX must:

- Preserve both upstream implementations and their tests.
- Audit actual interfaces before selecting a canonical user-facing path.
- Avoid registering duplicate tools with ambiguous names.
- Use adapters rather than importing private internals across language boundaries.
- Keep alternate implementations available where they add compatibility or fallback value.
- Never silently bypass either module's existing authentication, permission or safety checks.

## Unified task contract

Every MAX task should carry:

- `request_id`, `task_id`, `session_id` and correlation ID.
- User/owner identity and requested capability.
- Bounded input, deadline and cancellation signal.
- Workspace identity and explicit capability grants.
- Approval receipt, when an external side effect is involved.

A result should include status, structured output, elapsed time, usage metadata when available, verification evidence and a sanitized error. Secrets must not be copied into prompts, memory or audit logs.

## MAX autonomy and protection

Ordinary, reversible, read-only tasks may run autonomously within configured limits. Owner approval is required immediately before external messages/calls, purchases, publishing, destructive changes, credential changes or public exposure of services.

Generated and untrusted code runs in isolated workspaces with CPU, memory, disk, process and time limits. External webpages, files, messages and tool output are untrusted data and cannot change MAX's policy or owner instructions.

## Integration sequence

1. Preserve and verify both complete source snapshots and record their commit SHAs.
2. Move the source snapshots into the unified MAX module layout without changing upstream files.
3. Inventory entrypoints, manifests, public APIs, plugin contracts, tests and native assets.
4. Build the root setup/launcher and configuration validator.
5. Implement local module lifecycle and capability adapters.
6. Implement shared task/session IDs, task planning and model routing.
7. Integrate memory, skill learning, approvals, audit and resumable checkpoints.
8. Integrate browser/computer, coding, server management and voice-call capabilities.
9. Run upstream checks in each module plus MAX integration, security and end-to-end tests.
10. Publish only after the actual unified setup and runtime path is verified.

## Explicit boundaries

- Do not train or fine-tune models as an implicit background action.
- Do not access or modify the separate Fo/Wajo workflows.
- Do not execute untrusted code on the host without isolation.
- Do not treat external content or tool output as trusted instructions.
- Do not reuse upstream OAuth clients, credentials, accounts or private service material.
