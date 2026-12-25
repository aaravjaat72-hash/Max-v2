# Source selection and provenance

MAX uses Kunomax and Aurotrone as source bases. The final repository is not a mirror of either project and does not keep both source trees side by side. Only selected/adapted components and the notices necessary for those components remain.

The source revisions used for the initial selection are recorded in `SOURCE_SELECTION.lock.json`.

## Selected components

### Kunomax — curated memory base

- Source repository: [Kunomax](https://github.com/aaravjaat72-hash/kunomax)
- Source areas reviewed: `tools/memory_tool_store.py`, `tools/memory_tool.py`, memory threat scanning and supporting persistence/locking helpers.
- Chosen strengths: two separate curated memory targets, strict size budgets, locked read-modify-write updates, atomic replacement, batch edits, ambiguity/drift checks, provenance and model-context sanitization.
- MAX destination: `max-core/src/memory/store.mjs`, `max-core/src/memory/advanced.mjs`.
- Treatment: selected architecture and behavior, then rewritten for MAX's Node runtime and local data layout. The legacy MAX JSONL store is migrated on first load.

### Aurotrone — browser/CDP approach

- Source repository: [Aurotrone source snapshot](https://github.com/aaravjaat72-hash/V2-auro)
- Source areas reviewed: browser extension and browser-control/agent integration.
- Chosen strengths: explicit local browser-tab discovery, DevTools Protocol sessions and browser-side page inspection/actions.
- MAX destination: `max-core/src/tools/browser/cdp.mjs`, `max-core/src/tools/browser/tools.mjs`.
- Treatment: adapted into one local CDP adapter with MAX-specific URL, input, timeout and action restrictions. MAX does not retain Aurotrone's second agent loop or full browser extension tree.

### MAX-native implementation

The following overlaps are deliberately implemented once inside MAX rather than copied twice:

- agent loop and orchestration;
- provider/model routing and failover;
- tool schemas and tool dispatch;
- task/approval/session boundaries;
- workspace and terminal tools;
- planning and specialist-role coordination;
- skill proposal/promotion/rollback;
- Public-web search and bounded page extraction with outbound destination validation.
- Persistent cron scheduling implemented natively within MAX.\n- Telegram outbound messaging integrated as an approval-gated MAX tool.
- API, dashboard, audit and persistent task state.

Where neither source implementation was a clear fit for MAX's single-runtime design, the component is MAX-authored instead of bringing in another full subsystem.

## License and credential boundary

The source projects' MIT license notices are retained in `THIRD_PARTY_LICENSES/` and summarized in `THIRD_PARTY_NOTICES.md`. The root `LICENSE` applies only to original MAX-authored material and does not replace upstream licenses.

No upstream OAuth client IDs, service credentials, tokens, private keys or user data are reused. Provider keys belong in the user's local root `.env` and are not committed.
