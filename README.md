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

## Licensing

The root MAX license applies only to MAX-authored material. Imported source files retain their original licenses and copyright notices. See [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md) and the license files inside each source module.
