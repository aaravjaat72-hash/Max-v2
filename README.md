# MAX v2

**MAX — Personal AI Operating System**

MAX is the single final parent project. The complete committed source trees of **Kunomax** and **Aurotrone** are incorporated directly into this one repository, alongside MAX-authored orchestration, memory, planning, multi-agent, task recovery, skill governance, API, CLI and dashboard code.

There are no separately deployed Kunomax or Aurotrone products required for MAX operation. Their native language runtimes remain inside MAX because one source project is Python and the other TypeScript/Node.js; MAX owns setup, configuration, launch, task routing and the user-facing experience.

## What is included

- **Complete Kunomax source:** Python agent runtime, CLI/TUI, gateway, providers, tool registry, browser and computer-use tools, terminal/execution backends, approvals, persistence, skills, plugins, MCP, bots, cron, speech and tests.
- **Complete Aurotrone source:** TypeScript/Node.js gateway, agent core, provider and model integrations, channels, plugins/extensions, browser/computer use, memory/context, cron/hooks, voice-call integration, companion applications, tests and build assets.
- **MAX-owned intelligence:** task planning, dependency-aware execution, multi-agent coordination, model routing, shared memory policy, task ledger/resume, versioned skill proposals/rollback, approvals, autonomy policy, audit and source integrity.
- **MAX user interface:** one local dashboard for Assistant, Planner, Tasks, Memory, Skills Lab, Agents & Tools and Capability inventory.
- **One project interface:** one setup, install, doctor, CLI, API, dashboard, config and update/import workflow.

See [docs/FEATURE_INVENTORY.md](docs/FEATURE_INVENTORY.md) for the capability-to-source map and [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) for integration boundaries.

## Repository layout

```text
MAX-v2/
├── modules/
│   ├── aurotrone/          # Complete incorporated Aurotrone source tree
│   └── kunomax/            # Complete incorporated Kunomax source tree
├── max-core/               # MAX-owned orchestration and governance
├── max-ui/                 # MAX local dashboard
├── config/                 # Unified MAX configuration
├── docs/                   # Architecture, source audit and feature inventory
├── scripts/                # Source import and integrity checks
├── max.mjs                 # Single MAX CLI and supervisor
└── UPSTREAMS.lock.json     # Source commit, path-count and tree-hash locks
```

The source projects preserve their own directory layouts, code, tests, package manifests and lockfiles so their original implementations remain intact. The root MAX layer integrates their capabilities instead of flattening incompatible Python and TypeScript dependency graphs into one language.

## Source completeness and provenance

The source import copies committed Git-index paths from each upstream repository. It keeps tests, docs, workflows, manifests, lockfiles, assets and license notices. It excludes only Git metadata/history, local caches and private dotenv files; safe environment templates remain. Any Git submodule encountered causes the importer to stop rather than claim a complete copy.

`UPSTREAMS.lock.json` records both upstream commit SHAs, source tree hashes, destination tree hashes and imported tracked-path counts. `scripts/check-source-lock.mjs` checks required top-level project paths, counts the files/symlinks in each imported source folder and compares its exact Git tree hash to the recorded destination tree. The imported source trees are inside this repository at `modules/aurotrone/` and `modules/kunomax/`.

## Install and start MAX

Requirements: Node.js 26.1+, pnpm 12, uv and Python 3.14 for Kunomax's locked Python environment.

From the MAX repository root:

```bash
node max.mjs setup
node max.mjs doctor
node max.mjs install
node max.mjs start
```

Then open **http://127.0.0.1:8787** to use the MAX dashboard. Paste the API token and owner token created by `setup`. The dashboard keeps tokens in page memory only; it does not save them to localStorage/sessionStorage. The MAX API binds to loopback only by default.

`setup` creates `config/max.json`, a private root `.env` with separate API/owner tokens and the local data directory. `install` installs both incorporated projects' dependencies in their source folders while keeping one MAX setup/launcher.

## Use MAX

Run a task using the unified MAX task surface:

```bash
node max.mjs chat --kind coding --module aurotrone --model openrouter/provider-model "Inspect this project"
node max.mjs chat --kind research --module kunomax --model openrouter/provider-model "Research this question"
node max.mjs capabilities
node max.mjs agents
node max.mjs parallel --tasks-json '{"tasks":[{"kind":"research","prompt":"Research one topic"},{"kind":"coding","prompt":"Inspect a local codebase"}]}'
node max.mjs plan --plan-json '{"title":"Research task","objective":"Collect and summarize information","steps":[{"id":"research","kind":"research","effect":"read_only","prompt":"Research the requested topic."}]}'
node max.mjs tasks list
node max.mjs skills list
```

Configure task-specific routes in `config/max.json` under `modelRouting.routes`. Each route uses `module` (`aurotrone` or `kunomax`), `provider`, `model` and optionally `baseUrl`. Provider credentials remain in the appropriate local native configuration or environment; MAX does not invent or copy credentials.

### MAX Hybrid — one combined agent

MAX is not just a manager that picks one project. In **Hybrid** mode, both incorporated agents independently work on the same read-only request; MAX then runs a synthesis pass that compares their findings and returns one answer. Both original agents remain complete and can still be selected directly.

Add a hybrid route for each task kind you want to run in both engines:

```json
{
  "module": "hybrid",
  "engines": [
    { "module": "aurotrone", "provider": "YOUR_PROVIDER", "model": "YOUR_AUROTRONE_MODEL" },
    { "module": "kunomax", "provider": "YOUR_PROVIDER", "model": "YOUR_KUNOMAX_MODEL" }
  ],
  "synthesis": {
    "module": "aurotrone",
    "provider": "YOUR_PROVIDER",
    "model": "YOUR_SYNTHESIS_MODEL"
  }
}
```

The `engines` list must contain one route for each native project. The synthesis route may use either engine. Configure provider credentials in the native projects' own supported environment/configuration; the root MAX layer never copies secrets. Use the dashboard's **MAX Hybrid** execution mode or run:

```bash
node max.mjs chat --kind research --module hybrid "Research and compare this topic"
```

Hybrid mode is deliberately limited to read-only work so two independent agents cannot both modify the same files, send duplicate messages or place duplicate calls. For local changes and external actions, choose Auto or one native engine; protected actions remain subject to MAX owner approvals. If one agent or the synthesis pass fails, MAX returns an explicitly partial result rather than pretending both completed.

The original CLIs, apps, plugins and extension systems remain present inside MAX's source folders and can be reached through the MAX-managed root CLI when a native command is needed:

```bash
node max.mjs aurotrone --help
node max.mjs kunomax --help
node max.mjs gateway
```

MAX's own API includes health and capability discovery, single and parallel task execution, dependency-aware plan validation/execution, task history and recovery, shared local memory, versioned skill proposals/promotion/rollback and owner approval receipts.

## MAX-owned capabilities

| Area | MAX implementation |
|---|---|
| Planning | Dependency-aware plans, bounded steps and ordered execution batches |
| Multi-agent | Bounded child-task coordinator and parallel execution |
| Model routing | Task-kind routes, provider/model selection and bounded read-only fallback |
| Memory | Local persistent memory, provenance, search, export and owner-authorized deletion |
| Task recovery | Durable JSONL task ledger, recoverable-task listing and owner-gated resume |
| Self-improvement | Skill proposals, secret scanning, validation, version promotion and rollback |
| Autonomy | Supervised/balanced/autonomous modes with protected-change gates |
| Security | Local-only API, separate API/owner tokens, approvals, output limits, audit and secret redaction |
| Interface | One root CLI/API and local browser dashboard |

The two upstream projects also contain the original browser/computer, voice, messaging, provider, plugin, skill, terminal, MCP and application implementations. Their presence is recorded in the feature inventory. A source feature being present does not by itself mean every provider has credentials configured or every end-to-end flow has been tested.

## Verification status

The MAX CI workflow checks JavaScript and shell syntax, dashboard JavaScript syntax, JSON configuration, imported source provenance, MAX core unit tests, local server startup, dashboard delivery and authenticated API smoke tests. These checks do not constitute a full upstream build of both large projects, nor do they prove live provider calls, browser sessions, telephony, device control or every external integration. Those need separate runtime tests with the relevant dependencies and credentials.

## Safety and licensing

Ordinary read-only work can run within configured budgets. External messages/calls, purchases, publishing, destructive changes, credential changes and public exposure require owner approval. Untrusted external content remains data, not instructions. Generated/untrusted code must use isolated execution environments and their native approval/sandbox controls.

The root MAX license applies only to MAX-authored code and documents. Imported source keeps its original license and notices; dependency licenses remain in force. See [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md) and the source-module license files.

MAX does not train or fine-tune models automatically and does not access the separate Fo/Wajo workflows.
