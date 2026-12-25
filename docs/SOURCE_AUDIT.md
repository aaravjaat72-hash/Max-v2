# MAX v2 source audit

Audit date: 25 December 2026.

This is a static source review based on the connected GitHub repositories, repository trees, manifests, README files, license notices and representative source modules. It is not a claim that the entire combined project has been installed or executed.

## Source identity

| MAX source module | Repository | Default branch |
|---|---|---|
| Kunomax | [aaravjaat72-hash/kunomax](https://github.com/aaravjaat72-hash/kunomax) | main |
| Aurotrone | [aaravjaat72-hash/V2-auro](https://github.com/aaravjaat72-hash/V2-auro) | main |
| Final destination | [aaravjaat72-hash/Max-v2](https://github.com/aaravjaat72-hash/Max-v2) | main |

The confirmed second source repository name is `V2-auro`.

## Kunomax source findings

- Python project package: `kunomax-agent`.
- Python version declaration: `>=3.11,<3.15`; project comments identify Python 3.14 as the primary current target.
- Root Node tooling expects Node.js 26+ and pnpm 12.
- Entrypoints include `run_agent.py`, `cli.py` and the `kunomax` CLI package.
- Major source areas include `agent/`, `tools/`, `providers/`, `browser/`, `terminal_backends/`, `approval/`, `persistence/`, `plugins/`, `skills/` and `speech/`.
- Important existing capabilities include agent turn lifecycle, tool registration and dispatch, provider profiles, delegated/resumable tasks, skill authoring and improvement, session/memory providers, browser CDP, terminal backends, approvals and speech.

## Aurotrone source findings

- TypeScript/Node.js monorepo, package version observed: `2026.12.15`.
- Node version declaration: `>=24.16.0 <25 || >=26.1.0`.
- pnpm version pinned to 12.15.0.
- CLI entrypoint: `aurotrone.mjs`.
- Major source areas include `src/`, `packages/agent-core/`, `packages/ai/`, `packages/plugin-sdk/`, `extensions/`, `apps/` and `crates/`.
- Important existing capabilities include gateway/session/channel lifecycle, agent loop and tool dispatch, provider/plugin contracts, browser/computer control, memory extensions, scheduling, device integrations and voice-call adapters.
- The voice-call extension includes Twilio, Telnyx, Plivo and mock providers. Real calling requires provider credentials and a publicly reachable webhook; the mock provider does not provide real telephony.

## MAX integration requirements

MAX must incorporate both complete source codebases directly into one repository and expose them through one product surface. It is not sufficient for MAX to proxy requests to two separately deployed systems.

Both codebases already overlap in agent loops, tools, providers, memory, browser control, delegation and approvals. A flat copy into the same directory would break imports and dependency boundaries. The correct approach is a single polyglot MAX project that preserves each source module's native directory structure and manifests while adding MAX-owned integration code, a root supervisor and shared contracts.

The source modules are not external products. MAX must own their setup, lifecycle, configuration, health reporting and coordinated use. Local worker boundaries may be used where Python and Node.js need separate runtimes, but users must operate one MAX application.

## Import provenance

The import workflow writes `UPSTREAMS.lock.json` with the exact commit SHA for each source snapshot. The source inventory must be compared against those SHAs after every import.

## License findings

- Kunomax source includes an MIT license notice for Nous Research and an additional OAuth-client notice.
- V2-auro includes an MIT license notice for OpenClaw Foundation plus a `THIRD_PARTY_NOTICES.md`.
- The MAX root license applies only to MAX-authored material. Imported source retains its own copyright notices and license terms.
- Other dependencies remain under their own licenses; preserve dependency manifests, lockfiles and bundled notices.

## Verification still required

This static audit does not establish successful dependency installation, unit-test passage, cross-module integration, runtime startup, browser control, real telephony, performance or production readiness. Each must be tested separately and reported with actual results.
