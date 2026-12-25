# MAX

**MAX — Universal AI Agent**

MAX is one complete AI agent, not a manager that launches two other agents. It has one task loop, one provider router, one tool registry, one memory system, one approval policy and one persistent task model.

Kunomax and Aurotrone were used as source references. MAX keeps the strongest selected components, adapts them to one architecture and writes MAX-native replacements where neither source provides the right fit. The original 100,000+ file trees are not duplicated in this repository.

## What MAX contains

- One autonomous agent loop with bounded function/tool calling.
- Provider/model routing for OpenAI-compatible APIs, including OpenRouter, NVIDIA, Groq, DeepSeek and local OpenAI-compatible endpoints.
- Kunomax-inspired curated memory: separate `MEMORY.md` and `USER.md` stores, bounded size, file locking, atomic writes, provenance, ranked recall, optional model sharing and owner-controlled edits.
- Aurotrone-inspired local browser/CDP adapter for Chrome and Chromium.
- Public-web search and bounded page extraction, with local/private network destinations blocked.
- Persistent, timezone-aware cron scheduling for read-only agent jobs, with dashboard controls.
- Telegram outbound messaging through an allowlisted recipient and one-use owner approval.
- Workspace-bounded file tools and an allowlisted, shell-free developer command runner.
- Schema-aware tool registry, task-level tool permissions, per-tool timeouts, bounded output, approvals and audit.
- Specialist roles, bounded child-task coordination and dependency-aware planning.
- Persistent task history and controlled recovery.
- Versioned skill proposals, validation and rollback.
- One authenticated loopback API and one local dashboard.

Voice/telephony adapters, messaging channels, speech integration, full desktop control and media-generation pipelines remain planned. Scheduled automation currently runs read-only jobs only. Telegram outbound messages are supported only for configured chat IDs and require a fresh owner approval receipt.

## Repository layout

```text
MAX/
├── max-core/
│   ├── src/
│   │   ├── agent/          # One agent loop, orchestrator, coordinator and roles
│   │   ├── automation/     # Persistent cron scheduler
│   │   ├── channels/       # Outbound messaging adapters
│   │   ├── api/            # Authenticated localhost API
│   │   ├── capabilities/   # MAX capability inventory
│   │   ├── memory/         # The one canonical memory implementation
│   │   ├── planning/       # Plans and dependency execution
│   │   ├── providers/      # One model/provider router
│   │   ├── runtime/        # Single runtime composition
│   │   ├── security/       # Action policy and owner approvals
│   │   ├── skills/         # Versioned skills and rollback
│   │   ├── storage/        # Audit and task ledger
│   │   └── tools/          # One registry and domain-specific tools
│   │       ├── browser/
│   │       ├── web/         # Public-web search and safe page extraction
│   │       ├── memory/
│   │       ├── terminal/
│   │       └── workspace/
│   └── test/               # Tests grouped by the same feature domains
├── max-ui/                  # MAX dashboard
├── config/                  # Example and local runtime configuration
├── docs/                    # Architecture, inventory and source selection
├── scripts/                 # Test runner and curation checks
├── THIRD_PARTY_LICENSES/    # Upstream license notices for adapted components
├── max.mjs                  # Single MAX CLI
└── package.json
```

## Install and start

Requirements: Node.js 26.1 or later and pnpm 12.

```bash
pnpm install
node max.mjs setup
node max.mjs doctor
node max.mjs start
```

Open `http://127.0.0.1:8787`. The API binds to loopback by default. Paste the API token and owner token created by `setup`; the dashboard keeps them in page memory rather than browser storage.

## Configure a model

Copy the example configuration created by setup into `config/max.json`, then add a route under `modelRouting.routes`. A task-scoped model can also be supplied from the CLI:

```bash
node max.mjs chat --kind coding --provider openrouter --model your-model-id "Inspect this workspace and suggest a fix"
node max.mjs chat --kind research --provider nvidia --model your-model-id "Research this question"
```

Set the relevant provider credential in the root `.env`, for example `MAX_OPENROUTER_API_KEY` or `MAX_NVIDIA_API_KEY`. For Telegram, set `MAX_TELEGRAM_BOT_TOKEN` in `.env` and add numeric recipient IDs to `channels.telegram.allowedChatIds` in `config/max.json`. Never put the bot token in the JSON config or commit it. Local providers such as Ollama and LM Studio can use their local OpenAI-compatible endpoints without a cloud API key. MAX does not generate, copy or commit secrets.

## Core commands

```bash
node max.mjs chat --kind coding --provider openrouter --model your-model-id "Review this codebase"
node max.mjs capabilities
node max.mjs agents
node max.mjs plan --plan-json '{"title":"Review","objective":"Review a project","steps":[{"id":"inspect","kind":"coding","effect":"read_only","prompt":"Inspect the project."}]}'
node max.mjs plan-run --plan-json '{"title":"Review","objective":"Review a project","steps":[{"id":"inspect","kind":"coding","effect":"read_only","prompt":"Inspect the project."}]}'
node max.mjs tasks list
node max.mjs memory search "project architecture"
node max.mjs skills list
pnpm test
pnpm run check:curation
```

## Memory locations

MAX stores memory under `.max-data/memories/`:

- `MEMORY.md` — durable notes, project context and reusable decisions.
- `USER.md` — stable user preferences and profile context.

Writes are bounded and atomic. Credential-like content and instruction-injection patterns are rejected. Only memories explicitly marked as shareable can be added to model context. Old MAX JSONL memory is migrated on first load and is not deleted automatically.

## Safety and permissions

MAX scheduled jobs use the same orchestrator and persistent schedule store; cron jobs are restricted to read-only work and can be paused or deleted from the owner dashboard.

The agent sees only tools permitted by the task's declared effect. A read-only task cannot invoke write tools. Telegram outbound messages, external messages, calls, purchases, publishing, destructive changes, credential changes and public exposure require an owner approval receipt at the tool boundary. The Telegram adapter additionally enforces the configured recipient allowlist and exact task-target match. Read-only provider failover is allowed; tasks with side effects are not automatically retried on another provider.

Workspace file tools reject paths outside the configured workspace and block common credential/private-key paths. The terminal runner does not invoke a shell and only accepts its explicit command allowlist. Browser actions block password/file inputs and common consequential form actions. Web tools are read-only, validate DNS destinations, reject private/local networks and limit redirects and response size. Fetched pages are treated as untrusted data.

See [Architecture](docs/ARCHITECTURE.md), [Feature inventory](docs/FEATURE_INVENTORY.md) and [Source selection](docs/SOURCE_SELECTION.md) for implementation boundaries and provenance.
