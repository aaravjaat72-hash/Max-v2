# MAX v2 feature matrix

This file is a concise entry point. The authoritative, path-by-path source and MAX capability inventory is [FEATURE_INVENTORY.md](FEATURE_INVENTORY.md).

## One final repository

| Component | Included in MAX | How it is used |
|---|---|---|
| Complete Aurotrone source tree | `modules/aurotrone/` | Native TypeScript/Node.js CLI, extensions and packages, managed by MAX |
| Complete Kunomax source tree | `modules/kunomax/` | Native Python/Node.js CLI, tools and backends, managed by MAX |
| MAX intelligence layer | `max-core/` | Planning, routing, specialist agents, memory, ledger, approvals, audit, skills and tool registry |
| MAX dashboard | `max-ui/` | One local user interface |
| Setup and supervisor | `max.mjs`, `package.json` | One setup, install, doctor, CLI and server |
| Provenance and license notices | `UPSTREAMS.lock.json`, `THIRD_PARTY_NOTICES.md` | Source commit/tree verification and required upstream attribution |

## MAX-owned features

| Feature | Status |
|---|---|
| Unified local runtime and authenticated dashboard | Implemented; local API smoke-tested |
| Multi-agent coordinator and specialist roster | Implemented; bounded parallel execution and role/effect checks |
| Dependency-aware task planning | Implemented; plan validation and execution APIs |
| Model routing | Implemented; requires configured provider/model routes |
| Scoped advanced memory | Implemented; lexical relevance/freshness ranking and untrusted context builder |
| Durable task history and recovery | Implemented; owner-gated resume |
| Skill proposal/version/rollback lifecycle | Implemented; validation and owner gates |
| Built-in tool registry | Implemented; validated native handlers, timeouts, concurrency and approvals |
| Source feature readiness inventory | Implemented; checks the registered source paths exist |
| Browser/computer, telephony, channels, coding and server backends | Complete upstream source included; native integrations still require local dependencies, permissions and provider setup |

## Verification boundaries

Git tree hashes and tracked-path counts verify that the imported source snapshots match their locked upstream trees. MAX CI verifies syntax, configuration, source integrity, MAX unit tests, local server startup and authenticated dashboard/API smoke flows.

This does not prove every upstream project builds on every platform or that live provider calls, voice telephony, browser sessions, computer control and remote server actions work without their required credentials and system dependencies. See [FEATURE_INVENTORY.md](FEATURE_INVENTORY.md) for the detailed breakdown.
