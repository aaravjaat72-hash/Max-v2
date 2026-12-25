#!/usr/bin/env bash
set -Eeuo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
WORK="$(mktemp -d)"
trap 'rm -rf "$WORK"' EXIT

OWNER="aaravjaat72-hash"
KUNOMAX_URL="https://github.com/${OWNER}/kunomax.git"
AUROTRONE_URL="https://github.com/${OWNER}/V2-auro.git"

mkdir -p "$ROOT/modules"

# Migrate the first snapshot import into MAX's single internal source layout.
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
  local expected_files=0
  local copied_files=0

  echo "Cloning source snapshot: $name..." >&2
  git clone --depth 1 --single-branch --branch main "$url" "$checkout"

  local sha
  sha="$(git -C "$checkout" rev-parse HEAD)"

  mkdir -p "$destination"

  # Copy every committed file and symlink from the fresh checkout. Only Git
  # metadata and private local environment secrets are excluded. Dependencies,
  # generated assets, app bundles, coverage, caches and tracked build output
  # are not filtered out: if upstream committed them, MAX keeps them.
  rsync -a --delete \
    --exclude='.git/' \
    --exclude='.env' \
    --exclude='.env.local' \
    --exclude='.env.*.local' \
    "$checkout/" "$destination/"

  # Verify that every non-secret tracked path exists in MAX after the copy.
  while IFS= read -r -d '' relative_path; do
    case "$relative_path" in
      .env|.env.local|.env.*.local) continue ;;
    esac
    expected_files=$((expected_files + 1))
    if [[ ! -e "$destination/$relative_path" && ! -L "$destination/$relative_path" ]]; then
      echo "Missing imported path in $name: $relative_path" >&2
      return 4
    fi
  done < <(git -C "$checkout" ls-tree -r --name-only -z HEAD)

  copied_files="$(find "$destination" -type f -o -type l | wc -l | tr -d ' ')"
  if [[ "$copied_files" -ne "$expected_files" ]]; then
    echo "Import count mismatch for $name: expected $expected_files tracked paths, found $copied_files." >&2
    return 5
  fi

  printf '%s %s\n' "$sha" "$expected_files"
}

KUNOMAX_RESULT="$(clone_one kunomax "$KUNOMAX_URL")"
AUROTRONE_RESULT="$(clone_one aurotrone "$AUROTRONE_URL")"

read -r KUNOMAX_SHA KUNOMAX_FILES <<< "$KUNOMAX_RESULT"
read -r AUROTRONE_SHA AUROTRONE_FILES <<< "$AUROTRONE_RESULT"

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
      "path": "modules/kunomax",
      "tracked_paths": $KUNOMAX_FILES
    },
    "aurotrone": {
      "repository": "$AUROTRONE_URL",
      "branch": "main",
      "commit": "$AUROTRONE_SHA",
      "path": "modules/aurotrone",
      "tracked_paths": $AUROTRONE_FILES
    }
  }
}
EOF

rmdir "$ROOT/engines" 2>/dev/null || true

echo "Both complete source projects are now included inside MAX."
echo "Kunomax tracked paths copied: $KUNOMAX_FILES"
echo "Aurotrone tracked paths copied: $AUROTRONE_FILES"
