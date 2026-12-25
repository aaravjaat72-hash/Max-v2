# Import the two source engines

The initial source audit is complete. The import workflow and safe import
script are committed, but the engine folders are not considered imported
until the workflow finishes successfully.

## Run the one-time import

1. Open the [MAX-v2 repository](https://github.com/aaravjaat72-hash/Max-v2).
2. Open **Actions**.
3. Select **Import MAX engines**.
4. Select **Run workflow** on branch `main`.

The workflow reads the public source snapshots from:

- `aaravjaat72-hash/kunomax`
- `aaravjaat72-hash/V2-auro`

It imports them into:

- `engines/kunomax/`
- `engines/aurotrone/`

It also writes `UPSTREAMS.lock.json` with the exact commit SHA used for each
source tree.

## What the import script excludes

It does not copy Git history, dependency folders, local Python environments,
build outputs, caches, local `.env` secrets or local runtime databases.
Source code, tests, docs, manifests and license notices are retained.

The script refuses to overwrite a non-empty engine directory. This prevents a
later accidental run from replacing edits made inside MAX.

The workflow checks for files larger than 95 MiB because GitHub's standard Git
storage has a single-file size limit. If that check fails, no partial import
commit is pushed.

## After import

Confirm both engine directories and `UPSTREAMS.lock.json` exist. Then run:

```bash
pnpm install --frozen-lockfile
pnpm test
pnpm check:source-lock
```

The root MAX project has no third-party runtime dependencies, so installing
the root package is optional; each engine has its own dependency manifest and
must be installed from its own directory.

The import step only copies the upstream engines. It does not yet mean the
MAX bridge services are implemented or that a real model/provider route is
configured.
