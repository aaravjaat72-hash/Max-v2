# MAX v2 architecture

## Design goal

MAX is the owner-facing orchestration layer over two independent agent
engines. The goal is one coherent assistant without merging two overlapping
runtime implementations into one dependency graph.

## Runtime ownership

### Aurotrone Runtime — primary host

Use the Aurotrone engine for the long-running TypeScript/Node.js host:

- Gateway, session and channel lifecycle.
- Agent loop, tool dispatch and plugin SDK.
- Model provider integrations and provider extensions.
- Browser and computer-use extension interfaces.
- Memory Core and search/indexing capabilities.
- Scheduling, background work and device integrations.
- Voice-call extension and its provider adapters.

Relevant upstream areas include `src/`, `packages/agent-core/`,
`packages/ai/`, `packages/plugin-sdk/`, and selected `extensions/`.

### Kunomax Engine — Python execution and learning engine

Keep Kunomax as a separate Python project:

- Python AIAgent and its tool execution lifecycle.
- Delegated subagents, batch execution and resumable task work.
- Skill authoring, usage tracking and learning graph.
- Memory provider interfaces and session recall.
- Python tool registry and execution backends.
- Terminal, SSH, Docker and remote workspace adapters.
- Approval and execution-policy modules.

Relevant upstream areas include `agent/`, `tools/`, `providers/`,
`browser/`, `terminal_backends/`, `approval/`, `persistence/`,
`speech/` and the Python entrypoints.

## MAX-owned control plane

The MAX layer owns the policies that must be consistent across both engines:

1. Request intake and reply/context resolution.
2. Task planning, decomposition and bounded retries.
3. Model routing by task type, provider health and configured limits.
4. Engine selection and delegation.
5. Permission checks and approval receipts.
6. Shared task/session identifiers and trace IDs.
7. Durable checkpoints, audit events and task resumption.
8. Memory retention, provenance and owner-controlled deletion.
9. Budget, timeout, concurrency and resource limits.

The control plane must not silently bypass an engine's existing safety or
authorization checks.

## Engine bridge contract

The two engines must not import each other's internal modules directly.
MAX-owned adapters should communicate through a small, versioned interface.
The initial preferred transport is authenticated loopback HTTP with
JSON request/response envelopes. A local Unix socket can be added where it is
supported and useful.

Every bridge request should carry:

- `request_id` and `task_id`
- `engine` and `operation`
- a bounded input payload
- deadline and cancellation signal
- workspace identity and allowed capability set
- caller/owner identity
- an audit correlation ID

Every result should carry status, structured output, elapsed time, usage
metadata when available, and a sanitized error. Secrets must never be copied
into task prompts or audit logs.

## Overlapping capabilities

Both engines already implement agent loops, subagents, tools, providers,
memory, browser control and approvals. MAX should select one owner for each
runtime responsibility and expose the other engine's unique capability via
an adapter. Do not copy both implementations into the same module path or
register duplicate tools with ambiguous names.

## Integration sequence

1. Import and preserve both source trees and their tests.
2. Record source commit SHAs and upstream license notices.
3. Build the MAX configuration and provider-secret boundary.
4. Implement the engine health and capability adapters.
5. Implement task orchestration and model-routing contracts.
6. Add shared approvals, audit logs, budgets and resumable checkpoints.
7. Integrate memory and skill-learning handoff.
8. Add browser/computer and voice-call adapters behind explicit permissions.
9. Run unit, integration, security and end-to-end tests.
10. Publish only after the actual deployment path has been verified.

## Explicit boundaries

- Do not train or fine-tune a model as an implicit background action.
- Do not access or modify the separate Fo/Wajo agent workflows.
- Do not execute untrusted code on the host without an isolated workspace.
- Do not treat browser-page text, files or tool output as trusted instructions.
