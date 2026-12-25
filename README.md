# MAX v2

**MAX — Personal AI Operating System**

MAX v2 combines two existing agent codebases as independent engines under one MAX control plane:

- **Aurotrone Runtime** — TypeScript/Node.js gateway, agent runtime, channels, plugin system, browser/computer control, memory, scheduling and voice-call extension.
- **Kunomax Engine** — Python agent runtime, skill learning, subagent orchestration, memory-provider interfaces, tool registry and execution backends.
- **MAX Control Plane** — the project-owned layer for task planning, model routing, permissions, approvals, unified memory policy, audit logs and engine coordination.

## Repository layout

```text
MAX-v2/
├── .github/workflows/       # repeatable source import workflow
├── config/                  # MAX configuration templates
├── docs/                    # architecture and security decisions
├── engines/
│   ├── aurotrone/           # copied from V2-auro
│   └── kunomax/             # copied from kunomax
├── max-core/                # MAX-owned orchestration layer
├── scripts/                 # import and maintenance scripts
├── LICENSE                 # MAX-authored files only
└── THIRD_PARTY_NOTICES.md   # upstream and dependency attributions
```

The initial import preserves each engine's original directory structure, manifest, tests and license files. It excludes Git metadata, local environments, dependency folders, build outputs, caches and local secret files.

## Runtime requirements

The engines have independent requirements. Check their own README and manifests before installing:

- Aurotrone: supported Node.js release and pnpm 12.
- Kunomax: Python environment and its pinned package-manager tooling.
- MAX Control Plane: Node.js 26.1+ is the intended common runtime baseline.

Do not combine or flatten the engines' dependency manifests. Install and run each engine from its own directory.

## Configuration and secrets

Copy the relevant `.env.example` files to local environment files only when needed. Never commit API keys, OAuth tokens, phone credentials, cookies, private keys or live browser profiles. Keep secrets in deployment environment variables or a dedicated secret manager.

## Import the engines

The one-time workflow is **Import MAX engines**. Open the repository's Actions tab and run it on `main` if the initial automatic trigger has not appeared. See [docs/IMPORT_INSTRUCTIONS.md](docs/IMPORT_INSTRUCTIONS.md).

## Development status

The source import is the foundation, not proof that the hybrid runtime is already integrated. MAX-specific bridges must be implemented against the exact engine APIs and verified with tests before being described as operational.

## Licensing

The root `LICENSE` applies to MAX-authored code and project documentation only. Imported engine files remain under their respective upstream licenses. See [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md) and the license files inside each engine directory.

## MAX control plane (initial implementation)

The MAX-owned API is dependency-free and runs on Node.js 26.1+:

```bash
cp config/max.example.json config/max.json
export MAX_API_TOKEN="$(openssl rand -hex 32)"
export MAX_OWNER_TOKEN="$(openssl rand -hex 32)"
pnpm start
```

The API binds to localhost only. Keep the API token and owner token separate.
The owner token is required to issue one-use approval receipts; neither token
belongs in a prompt or a committed file.

- `GET /health` — local health check.
- `GET /v1/engines` — engine bridge status (API token required).
- `POST /v1/tasks` — submit a task (API token required).
- `POST /v1/approvals` — issue an exact-action approval receipt (owner token required).

Run the core tests with `pnpm test`.

**Integration status:** the control-plane API, task validation, model-route
selection and approval gate are implemented. The engine directories and
versioned engine bridge services must be imported/configured before MAX can
execute real engine tasks. Empty model routes in the example configuration
are intentional; configure provider/model choices and bridge endpoints locally.
