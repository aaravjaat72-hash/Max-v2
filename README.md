# MAX v2

**MAX — Personal AI Operating System**

MAX is one complete software project and one final repository. It incorporates the source code and capabilities of both selected projects directly into MAX, then adds MAX-owned intelligence and product features.

## Included source code

- **Aurotrone source** — the complete TypeScript/Node.js codebase, including its gateway, agent and provider code, channels, extensions, browser/computer control, memory, scheduling, applications, tests, assets and documentation.
- **Kunomax source** — the complete Python/Node.js codebase, including its agent runtime, tools, model providers, browser and computer-use code, memory providers, skill-learning system, execution backends, tests, assets and documentation.
- **MAX-owned code** — unified orchestration, model selection, memory policy, multi-agent coordination, permissions, auditability, self-improving tools, unified setup, CLI/API and user interface.

The imported projects are internal source modules of MAX, not external products that users must separately deploy or manage.

## Single-project rule

MAX has one repository, one owner-facing product, one configuration surface, one setup/launcher experience and one release process. Internal source folders preserve their native project layouts and dependency manifests so upstream code continues to build correctly.

The two source projects use different languages. TypeScript/Node.js and Python dependencies therefore remain declared in their own internal module manifests, while MAX provides the unified setup and runtime supervision. This is an implementation boundary inside one product, not two separately operated systems.

## Repository layout

```text
MAX-v2/
├── modules/
│   ├── aurotrone/          # Complete incorporated Aurotrone source
│   └── kunomax/            # Complete incorporated Kunomax source
├── max-core/               # MAX-owned application and orchestration
├── config/                 # Unified MAX configuration
├── docs/                   # Architecture, audits and security decisions
├── scripts/                # Unified setup, source maintenance and checks
├── LICENSE                 # MAX-authored material only
└── THIRD_PARTY_NOTICES.md  # Upstream and dependency attributions
```

## Preservation policy

The source import preserves committed source code, tests, documentation, manifests, lockfiles, assets, workflows and license notices. It excludes Git history, installed dependency directories, local environments, caches and private local secrets. Tracked build/runtime assets are retained; source folders are not flattened or stripped of files merely to make the directory tree look smaller.

Where both projects implement the same capability, MAX will preserve both original implementations and tests, choose one canonical user-facing route, and use explicit compatibility adapters or fallbacks. No original feature is removed simply because another implementation overlaps it.

## Feature matrix

See [docs/FEATURE_MATRIX.md](docs/FEATURE_MATRIX.md) for the full source-feature inventory, MAX-owned capabilities, availability checks and deployment requirements.

## MAX CLI

```bash
node max.mjs setup
node max.mjs doctor
node max.mjs install
node max.mjs capabilities
node max.mjs plan --plan-json '{"title":"Example","objective":"Run a task","steps":[{"id":"step-1","prompt":"Research a topic"}]}'
node max.mjs plan-run --plan-json '{"title":"Example","objective":"Run a task","steps":[{"id":"step-1","prompt":"Research a topic"}]}'
node max.mjs tasks list
node max.mjs tasks recoverable
node max.mjs memory search "project preferences"
node max.mjs aurotrone --help
node max.mjs kunomax --help
```

## MAX capabilities

The MAX-owned layer is being built to provide:

- Multi-agent planning, delegation and coordination.
- Unified, provenance-aware memory and task resumption.
- Model/provider routing and bounded fallback.
- Browser, computer and software-development workflows.
- Voice-call integration through configured providers.
- Server and workspace management.
- Self-improving tools and skills with versioning and rollback.
- Owner approvals for external or destructive actions.
- Sandboxed execution, budgets, timeouts and audit logs.

## Current status

The two source snapshots have been imported successfully. The single-project source layout and integration layer are being prepared. A successful source import is not yet proof that every feature is integrated, that the combined project builds, or that every runtime path has passed tests. Those claims will be made only after the relevant checks pass.

## Unified MAX commands

MAX provides one root CLI. The incorporated Aurotrone and Kunomax CLIs remain available through it, while MAX's own task runner dispatches to their native local entrypoints.

Requirements: Node.js 26.1+, pnpm 12, uv, and Python 3.14 for Kunomax's locked environment.

```bash
node max.mjs setup
node max.mjs doctor
node max.mjs install
```

`setup` creates `config/max.json`, a private root `.env` with separate API/owner tokens, and the local audit directory. `install` installs the two incorporated projects' dependencies in their own folders; it does not install a second copy of MAX or create separate deployments.

To run a task through one of the incorporated native agents:

```bash
node max.mjs chat --engine aurotrone --model openrouter/provider-model "Inspect this project"
node max.mjs chat --engine kunomax --model openrouter/provider-model "Research this question"
```

You can also configure task-specific routes in `config/max.json` under `modelRouting.routes`. Each route has an `engine` (`aurotrone` or `kunomax`), `provider` and `model`. Provider credentials remain in the corresponding native module's local configuration or environment; MAX does not copy or invent credentials.

The native CLIs remain accessible from the one MAX command:

```bash
node max.mjs aurotrone --help
node max.mjs kunomax --help
node max.mjs gateway
node max.mjs start
```

`start` runs the MAX API on loopback only. `gateway` starts Aurotrone's local Gateway. The MAX API uses the root `.env` tokens created by `setup`; do not expose it publicly without a separately reviewed authentication and network design.

MAX also includes a local persistent memory store and bounded parent-level task coordination:

```bash
node max.mjs memory remember --type project --source owner_note --project MAX --text "MAX is the single final repository" --share-with-models
node max.mjs memory search --query "single final repository"
node max.mjs memory export
node max.mjs parallel --tasks-json '{"tasks":[{"kind":"research","effect":"read_only","prompt":"Research topic A"},{"kind":"coding","effect":"read_only","prompt":"Inspect project code"}]}'
```

Memory records retain type, source provenance, sensitivity label, timestamps, project/session labels and metadata. They are not sent to models unless you explicitly add `--share-with-models`; only normal-sensitivity records with that flag are eligible for task context. Sensitive records are blocked unless the local MAX policy explicitly enables them, and even then they are not shared with models. Deletion is owner-authorized.

The loopback API also exposes `POST /v1/parallel-tasks`, `GET/POST /v1/memory`, owner-only memory export/deletion, `GET /v1/modules` and `POST /v1/tasks`. Parallel plans are capped by `budgets.maxChildAgents` and runtime concurrency limits. Provider fallback is bounded and applies automatically only to retryable read-only tasks; local writes and external side effects are not automatically retried.

## Integration status

The first MAX-owned integration layer is implemented and CI-checked:

- One MAX setup, doctor, install, CLI and local API entrypoint.
- Local process adapters that invoke both incorporated source projects from inside this repository; no remote engine URLs are required.
- Per-task model routes and bounded fallback for retryable read-only tasks only.
- Bounded parent-level parallel task execution across the two native modules.
- Local JSONL memory with provenance, query, export, owner-only deletion and credential-like content rejection.
- Owner approval receipts, task audit events and a loopback-only authenticated API.
- Source commit locks, license notices, JavaScript syntax checks and MAX core unit tests.

This is not yet the finished autonomous AI operating system. MAX still needs AI-generated planning/decomposition, health/cost-aware model selection, deeper cross-module memory retrieval and consolidation, unified capability/tool discovery, end-to-end permissions across every native channel, a dedicated MAX UI, and coordinated lifecycle/health management for browser, voice, server and messaging features. The original modules contain these native features, but MAX-specific unified workflows still need to be connected and tested. No real provider call or telephony session has been claimed as tested.

## Licensing

The root MAX license applies only to MAX-authored material. Imported source files retain their original licenses and copyright notices. See [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md) and the license files inside each source module.
