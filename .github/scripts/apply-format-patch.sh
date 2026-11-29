#!/usr/bin/env bash
set -euo pipefail

PATCH="$1"
WORK="$2"

refuse() {
  echo "Refusing to push: $1" >&2
  exit 1
}

check_paths() {
  local path
  while IFS= read -r path; do
    if [[ "$path" == *.github* ]]; then
      refuse "$path is under .github/"
    fi
  done
}

if [ ! -s "$PATCH" ]; then
  echo "No changes to apply"
  exit 0
fi

NUMSTAT=$(git apply --numstat "$PATCH") || refuse "the patch cannot be parsed"
printf '%s\n' "$NUMSTAT" | cut -f3- | check_paths
{ grep -E '^(rename|copy) (from|to) ' "$PATCH" || true; } | sed -E 's/^(rename|copy) (from|to) //' | check_paths

BASE=$(git -C "$WORK" rev-parse HEAD)
if ! git -C "$WORK" -c core.hooksPath=/dev/null -c user.name='github-actions[bot]' -c user.email='41898282+github-actions[bot]@users.noreply.github.com' am -q "$PATCH"; then
  git -C "$WORK" am --abort || true
  if git -C "$WORK" apply --check -R "$PATCH"; then
    echo "Changes are already present on the branch"
    exit 0
  fi
  refuse "the patch does not apply to the branch"
fi

git -C "$WORK" diff --no-renames --name-only "$BASE" HEAD | check_paths
echo "Applied the patch"
