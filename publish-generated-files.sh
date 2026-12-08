#!/usr/bin/env bash
set -euo pipefail

BRANCH="${PUBLISH_BRANCH:-main}"
MAX_PUSH_ATTEMPTS=5

git add generated
if git diff --staged --quiet; then
  echo "No changes to commit"
  exit 0
fi

git commit -m "autogen: release [ci skip]"

attempt=1
while true; do
  if git push origin "$BRANCH"; then
    echo "Pushed generated files on attempt $attempt"
    exit 0
  fi
  if [ "$attempt" -ge "$MAX_PUSH_ATTEMPTS" ]; then
    echo "Error: push rejected $MAX_PUSH_ATTEMPTS times"
    exit 1
  fi
  echo "Push rejected; replaying the generated commit on top of the new $BRANCH"
  git fetch origin "$BRANCH"
  # --autostash keeps tracked files the generation step rewrote outside
  # generated/ (not published) and restores them after the replay.
  if ! git rebase --autostash -X theirs "origin/$BRANCH"; then
    if [ -d "$(git rev-parse --git-path rebase-merge)" ] ||
      [ -d "$(git rev-parse --git-path rebase-apply)" ]; then
      git rebase --abort
    fi
    echo "Error: could not replay the generated commit onto origin/$BRANCH"
    exit 1
  fi
  attempt=$((attempt + 1))
done
