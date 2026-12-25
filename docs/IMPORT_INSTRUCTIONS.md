# MAX source incorporation

The first import of both source snapshots completed successfully. The import workflow is now being updated to keep both complete source codebases directly inside the single MAX repository under `modules/`.

## Source repositories

- `aaravjaat72-hash/kunomax`
- `aaravjaat72-hash/V2-auro`

## Destination inside MAX

- `modules/kunomax/`
- `modules/aurotrone/`

The source folders are internal parts of MAX's single codebase. They are not separate remote engines or separately managed products.

## What is preserved

The importer copies committed source files, tests, documentation, manifests, lockfiles, workflows, assets, notices and tracked runtime/build assets. It records exact upstream commit SHAs in `UPSTREAMS.lock.json`.

It excludes only Git metadata, installed dependency directories, local virtual environments, caches, private local environment files, transient logs and bytecode. The import script must not discard committed source/assets merely because a folder is named `dist`, `build` or `target`.

## After source import

The next stages are a full file inventory, entrypoint/dependency audit, root setup/launcher, native module adapters and MAX integration tests. Source import by itself does not mean the combined project is already runnable.
