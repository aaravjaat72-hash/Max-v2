#!/usr/bin/env bash
set -Eeuo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
WORK="$(mktemp -d)"
trap 'rm -rf "$WORK"' EXIT

OWNER="aaravjaat72-hash"
KUNOMAX_URL="https://github.com/${OWNER}/kunomax.git"
AUROTRONE_URL="https://github.com/${OWNER}/V2-auro.git"

mkdir -p "$ROOT/engines"

for name in kunomax aurotrone; do
  if [[ -d "$ROOT/engines/$name" ]] && find "$ROOT/engines/$name" -mindepth 1 -maxdepth 1 -print -quit | grep -q .; then
    echo "Refusing to overwrite existing engines/$name. Back up or move it first." >&2
    exit 2
  fi
done

clone_one() {
  local name="$1"
  local url="$2"
  local checkout="$WORK/$name"

  echo "Cloning $name..." >&2
  git clone --depth 1 --single-branch --branch main "$url" "$checkout"

  local sha
  sha="$(git -C "$checkout" rev-parse HEAD)"

  # Copy source, tests, docs, manifests and notices. Never copy Git metadata,
  # local credentials, dependency installs, caches or generated build output.
  mkdir -p "$ROOT/engines/$name"
  rsync -a \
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
    --exclude='dist/' \
    --exclude='build/' \
    --exclude='target/' \
    --exclude='.env' \
    --exclude='.env.local' \
    --exclude='.env.*.local' \
    --exclude='.envrc' \
    --exclude='*.pyc' \
    --exclude='*.log' \
    --exclude='.DS_Store' \
    "$checkout/" "$ROOT/engines/$name/"

  printf '%s\n' "$sha"
}

KUNOMAX_SHA="$(clone_one kunomax "$KUNOMAX_URL")"
AUROTRONE_SHA="$(clone_one aurotrone "$AUROTRONE_URL")"

if [[ ! -f "$ROOT/engines/kunomax/LICENSE" || ! -f "$ROOT/engines/aurotrone/LICENSE" ]]; then
  echo "An upstream license file is missing; refusing to finish the import." >&2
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
      "path": "engines/kunomax"
    },
    "aurotrone": {
      "repository": "$AUROTRONE_URL",
      "branch": "main",
      "commit": "$AUROTRONE_SHA",
      "path": "engines/aurotrone"
    }
  }
}
EOF

echo "Imported both source trees. Review UPSTREAMS.lock.json and THIRD_PARTY_NOTICES.md."
