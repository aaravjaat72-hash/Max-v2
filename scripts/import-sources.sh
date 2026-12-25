#!/usr/bin/env bash
set -Eeuo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
WORK="$(mktemp -d)"
trap 'rm -rf "$WORK"' EXIT

OWNER="aaravjaat72-hash"
KUNOMAX_URL="https://github.com/${OWNER}/kunomax.git"
AUROTRONE_URL="https://github.com/${OWNER}/V2-auro.git"

mkdir -p "$ROOT/modules"

clone_one() {
  local name="$1"
  local url="$2"
  local checkout="$WORK/$name"
  local destination="$ROOT/modules/$name"
  local expected_files=0
  local copied_files=0

  echo "Cloning source snapshot: $name..." >&2
  git clone --depth 1 --single-branch --branch main "$url" "$checkout"

  local sha source_tree
  sha="$(git -C "$checkout" rev-parse HEAD)"
  source_tree="$(git -C "$checkout" rev-parse 'HEAD^{tree}')"

  local gitlinks
  gitlinks="$(git -C "$checkout" ls-tree -r HEAD | awk '$1 == "160000" { print $0 }')"
  if [[ -n "$gitlinks" ]]; then
    echo "Source $name contains Git submodules. Import them explicitly before claiming a complete snapshot:" >&2
    echo "$gitlinks" >&2
    return 6
  fi

  rm -rf "$destination"
  mkdir -p "$destination"

  # Copy every index-tracked path. checkout-index does not apply
  # .gitattributes export-ignore rules, so committed tests/docs/assets remain.
  git -C "$checkout" checkout-index --all --force --prefix="$destination/"

  # Never copy private dotenv files. Keep harmless templates and examples.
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

  # Calculate the imported directory tree using an isolated temporary Git
  # index. This never modifies the real checkout index.
  local temporary_index="$WORK/$name.index"
  GIT_INDEX_FILE="$temporary_index" git -C "$ROOT" read-tree HEAD
  GIT_INDEX_FILE="$temporary_index" git -C "$ROOT" add --force -- "modules/$name"
  local staged_root_tree destination_tree
  staged_root_tree="$(GIT_INDEX_FILE="$temporary_index" git -C "$ROOT" write-tree)"
  destination_tree="$(git -C "$ROOT" ls-tree "$staged_root_tree" "modules/$name" | awk '{print $3}')"
  if [[ ! "$destination_tree" =~ ^[a-f0-9]{40}$ ]]; then
    echo "Could not calculate imported tree hash for $name." >&2
    return 7
  fi
  if [[ "$destination_tree" != "$source_tree" ]]; then
    echo "Source/destination Git tree mismatch for $name: source=$source_tree destination=$destination_tree" >&2
    return 8
  fi

  printf '%s %s %s %s\n' "$sha" "$expected_files" "$source_tree" "$destination_tree"
}

KUNOMAX_RESULT="$(clone_one kunomax "$KUNOMAX_URL")"
AUROTRONE_RESULT="$(clone_one aurotrone "$AUROTRONE_URL")"

read -r KUNOMAX_SHA KUNOMAX_FILES KUNOMAX_SOURCE_TREE KUNOMAX_DEST_TREE <<< "$KUNOMAX_RESULT"
read -r AUROTRONE_SHA AUROTRONE_FILES AUROTRONE_SOURCE_TREE AUROTRONE_DEST_TREE <<< "$AUROTRONE_RESULT"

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
      "source_tree": "$KUNOMAX_SOURCE_TREE",
      "destination_tree": "$KUNOMAX_DEST_TREE",
      "path": "modules/kunomax",
      "tracked_paths": $KUNOMAX_FILES
    },
    "aurotrone": {
      "repository": "$AUROTRONE_URL",
      "branch": "main",
      "commit": "$AUROTRONE_SHA",
      "source_tree": "$AUROTRONE_SOURCE_TREE",
      "destination_tree": "$AUROTRONE_DEST_TREE",
      "path": "modules/aurotrone",
      "tracked_paths": $AUROTRONE_FILES
    }
  }
}
EOF

rmdir "$ROOT/engines" 2>/dev/null || true

echo "Both complete source projects are now incorporated inside MAX."
echo "Kunomax tracked paths copied: $KUNOMAX_FILES"
echo "Aurotrone tracked paths copied: $AUROTRONE_FILES"
