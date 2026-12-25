#!/usr/bin/env bash
set -Eeuo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
WORK="$(mktemp -d)"
trap 'rm -rf "$WORK"' EXIT

OWNER="aaravjaat72-hash"
KUNOMAX_URL="https://github.com/${OWNER}/kunomax.git"
AUROTRONE_URL="https://github.com/${OWNER}/V2-auro.git"

mkdir -p "$ROOT/modules"

# Migrate the already-imported directories without changing their contents.
# The old folder name was only used for the first snapshot import; MAX now
# owns both codebases as internal source modules in one unified project.
if [[ -d "$ROOT/engines/kunomax" && ! -e "$ROOT/modules/kunomax" ]]; then
  mv "$ROOT/engines/kunomax" "$ROOT/modules/kunomax"
fi
if [[ -d "$ROOT/engines/aurotrone" && ! -e "$ROOT/modules/aurotrone" ]]; then
  mv "$ROOT/engines/aurotrone" "$ROOT/modules/aurotrone"
fi

clone_one() {
  local name="$1"
  local url="$2"
  local checkout="$WORK/$name"
  local destination="$ROOT/modules/$name"

  echo "Cloning source snapshot: $name..." >&2
  git clone --depth 1 --single-branch --branch main "$url" "$checkout"

  local sha
  sha="$(git -C "$checkout" rev-parse HEAD)"

  mkdir -p "$destination"

  # Git clone contains committed upstream files only. Preserve all committed
  # source, tests, docs, manifests, assets and generated files. Exclude only
  # VCS metadata, local dependency environments, caches and private secrets.
  rsync -a --delete \
    --exclude='.git/' \
    --exclude='node_modules/' \
    --exclude='.venv/' \
    --exclude='venv/' \
    --exclude='__pycache__/' \
    --exclude='.pytest_cache/' \
    --exclude='.mypy_cache/' \
    --exclude='.ruff_cache/' \
    --exclude='.turbo/' \
    --exclude='.next/' \
    --exclude='coverage/' \
    --exclude='.env' \
    --exclude='.env.local' \
    --include='.env.example' \
    --include='.env.sample' \
    --include='.env.template' \
    --exclude='.env.*' \
    --exclude='*.pyc' \
    --exclude='.DS_Store' \
    "$checkout/" "$destination/"

  printf '%s\n' "$sha"
}

KUNOMAX_SHA="$(clone_one kunomax "$KUNOMAX_URL")"
AUROTRONE_SHA="$(clone_one aurotrone "$AUROTRONE_URL")"

if [[ ! -f "$ROOT/modules/kunomax/LICENSE" || ! -f "$ROOT/modules/aurotrone/LICENSE" ]]; then
  echo "An upstream license file is missing; refusing to finish the source import." >&2
  exit 3
fi

cat > "$ROOT/UPSTREAMS.lock.json" <<EOF
{
  "generated_at": "$(date -u +%Y-%m-%dT%H:%M:%SZ)",
  "sources": {
    "kunomax": {
      "repository": "$KUNOMAX_URL",
      "branch": "main",
      "commit": "$KUNOMAX_SHA",
      "path": "modules/kunomax"
    },
    "aurotrone": {
      "repository": "$AUROTRONE_URL",
      "branch": "main",
      "commit": "$AUROTRONE_SHA",
      "path": "modules/aurotrone"
    }
  }
}
EOF

# Remove the now-empty legacy directory after the tracked contents have moved.
rmdir "$ROOT/engines" 2>/dev/null || true

echo "Both complete source snapshots are now part of the unified MAX project."
echo "Review UPSTREAMS.lock.json and THIRD_PARTY_NOTICES.md."
