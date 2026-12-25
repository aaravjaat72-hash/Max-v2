#!/usr/bin/env bash
set -Eeuo pipefail

ROOT="$(cd "$(dirname "\${BASH_SOURCE[0]}")/.." && pwd)"
WORK="$(mktemp -d)"
trap 'rm -rf "$WORK"' EXIT

OWNER="aaravjaat72-hash"
KUNOMAX_URL="https://github.com/\${OWNER}/kunomax.git"
AUROTRONE_URL="https://github.com/\${OWNER}/V2-auro.git"

mkdir -p "$ROOT/modules"

# MAX vendors the two full committed source trees directly into one repository.
# git archive reads raw Git blobs, preserving CRLF and binary-sensitive bytes.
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

  local gitlinks
  gitlinks="$(git -C "$checkout" ls-tree -r HEAD | awk '$1 == "160000" { print $0 }')"
  if [[ -n "$gitlinks" ]]; then
    echo "Source $name contains Git submodules. Import them explicitly before claiming a complete snapshot:" >&2
    echo "$gitlinks" >&2
    return 6
  fi

  rm -rf "$destination"
  mkdir -p "$destination"
  git -C "$checkout" archive --format=tar HEAD | tar -xf - -C "$destination"

  # Never copy local credentials. Keep harmless environment templates.
  while IFS= read -r -d '' relative_path; do
    local base_name
    base_name="$(basename "$relative_path")"
    case "$base_name" in
      .env|.env.*)
        case "$base_name" in
          .env.example|.env.sample|.env.template|.env.dist) ;;
          *) rm -f "$destination/$relative_path" ;;
        esac
        ;;
    esac
  done < <(git -C "$checkout" ls-tree -r --name-only -z HEAD)

  while IFS= read -r -d '' relative_path; do
    local base_name
    base_name="$(basename "$relative_path")"
    case "$base_name" in
      .env|.env.*)
        case "$base_name" in
          .env.example|.env.sample|.env.template|.env.dist) ;;
          *) continue ;;
        esac
        ;;
    esac
    expected_files=$((expected_files + 1))
    if [[ ! -e "$destination/$relative_path" && ! -L "$destination/$relative_path" ]]; then
      echo "Missing imported path in $name: $relative_path" >&2
      return 4
    fi
  done < <(git -C "$checkout" ls-tree -r --name-only -z HEAD)

  copied_files="$(find "$destination" \( -type f -o -type l \) | wc -l | tr -d ' ')"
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

for license in "$ROOT/modules/kunomax/LICENSE" "$ROOT/modules/aurotrone/LICENSE"; do
  [[ -f "$license" ]] || { echo "Missing upstream license: $license" >&2; exit 3; }
done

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
