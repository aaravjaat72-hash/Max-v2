# Source repository audit

Audit performed against the connected GitHub repositories on 25 December 2026.
This is a static source review; the code was not installed or executed as part
of this audit.

## Repository identity and provenance

| MAX source | Fork / local repository | Upstream parent | Default branch |
|---|---|---|---|
| Kunomax | [aaravjaat72-hash/kunomax](https://github.com/aaravjaat72-hash/kunomax) | [aurotrone/kunomax](https://github.com/aurotrone/kunomax) | main |
| Aurotrone | [aaravjaat72-hash/V2-auro](https://github.com/aaravjaat72-hash/V2-auro) | [aurotrone/aurotrone](https://github.com/aurotrone/aurotrone) | main |
| Destination | [aaravjaat72-hash/Max-v2](https://github.com/aaravjaat72-hash/Max-v2) | New MAX repository | main |

GitHub compare results showed both source forks were identical to their
upstream main branches at audit time: zero commits ahead, zero behind and
zero changed files. The source repositories are therefore clean upstream
snapshots, not forks containing additional private MAX modifications.

The exact source name confirmed for the second repository is `V2-auro`.

## Kunomax findings

**Stack and entrypoints**

- Python project package: `kunomax-agent`.
- Python compatibility range declared in `pyproject.toml`: `>=3.11,<3.15`.
  Its build comments identify Python 3.14 as the current primary target.
- Root Node tooling expects Node.js 26+ and pnpm 12.
- Main agent runner: `run_agent.py`; interactive CLI: `cli.py`.

**Useful existing subsystems**

- `agent/subagents/`: batch and background agents, child-run lifecycle,
  resumable execution, routing, receipts, progress and worktree support.
- `agent/memory_manager.py`, `agent/memory_provider.py`,
  `agent/memory_context.py`: provider-based memory lifecycle and context
  injection.
- `agent/learning_graph.py`, `agent/learn_prompt.py`: learning graph and
  reusable skill authoring workflow.
- `tools/registry.py`, `tools/calls.py`: central tool registration,
  argument normalization, policy/middleware and tool dispatch.
- `providers/`: model provider abstraction and profiles.
- `browser/`: browser process lifecycle, sessions and CDP support.
- `terminal_backends/`: local, Docker, SSH and remote execution backends.
- `approval/`: approval contexts and tool policy.
- `persistence/`: durable state and lifecycle support.

**MAX role**

Use Kunomax as the Python specialist engine for Python-native tools,
skill-learning workflows and selected delegated workloads. Its memory and
subagent systems should be accessed through adapters, not imported into the
Aurotrone runtime as if they were Node modules.

## Aurotrone findings

**Stack and entrypoints**

- TypeScript/Node.js monorepo; package version observed: `2026.12.15`.
- Node.js engine range: `>=24.16.0 <25 || >=26.1.0`.
- Package manager pinned to pnpm 12.15.0.
- CLI entrypoint: `aurotrone.mjs`.

**Useful existing subsystems**

- `packages/agent-core/`: agent loop, tool execution, stream handling,
  interruption, validation and runtime contracts.
- `packages/ai/`: model transport, provider interfaces, request handling
  and provider compatibility logic.
- `packages/plugin-sdk/`: plugin/provider runtime contracts and SDK.
- `src/gateway/`: gateway server, authentication, approvals, channel
  lifecycle, sessions and worker coordination.
- `src/agents/subagents/`: delegated-agent lifecycle, spawn policies,
  depth controls and task result handling.
- `extensions/browser/`: browser extension with Playwright/CDP integration.
- `extensions/memory-core/`: memory storage, embedding, indexing, retrieval
  and hybrid search.
- `extensions/openai/` and `extensions/deepseek/`: provider integrations.
- `extensions/telegram/` and `extensions/github/`: channel/tool integrations.
- `extensions/voice-call/`: Twilio, Telnyx, Plivo and mock provider adapters.

**Voice-call constraint**

The mock voice provider is for local development only. Real phone calls
require provider credentials and a publicly reachable webhook. The code does
not provide a free phone number or free telephony service.

**MAX role**

Use Aurotrone as the primary TypeScript/Node host for gateway, chat,
provider/plugin lifecycle, browser/computer control, scheduling, channel
connectivity and the memory extension.

## Overlap and merge risks

Both repositories already contain implementations for agent loops, tool
dispatch, model providers, memory, browser control, delegation, scheduling
and approval checks.

A flat merge would create:
- duplicate ownership of agent turns and tool calls;
- incompatible provider and memory interfaces;
- Python/Node dependency conflicts;
- overlapping tool names and approval behavior;
- fragile imports caused by moving source files outside their project roots.

Therefore, MAX keeps the two source trees in separate directories and
introduces explicit versioned adapters. Existing source paths and project
manifests are preserved.

## License findings

- Kunomax source declares MIT in its Python project metadata and includes an
  MIT license notice for Nous Research, together with an additional notice
  about upstream OAuth credentials.
- V2-auro includes an MIT license notice for OpenClaw Foundation.
- The MAX root license applies only to MAX-authored material. Imported
  source trees retain their own license files and notices; dependency
  licenses remain applicable.

## Verification limits

This audit used repository metadata, directory listings, manifests, README,
license files and representative source modules. No full dependency install,
unit test suite, integration test or runtime benchmark has been executed.
The import workflow must record the exact imported commit SHAs in
`UPSTREAMS.lock.json` so later reviews can identify the exact source code.
