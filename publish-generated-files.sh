#!/usr/bin/env bash
set -euo pipefail

BRANCH="${PUBLISH_BRANCH:-main}"
MAX_PUSH_ATTEMPTS=5
REGENERATE_COMMAND="${PUBLISH_GENERATE_COMMAND:-}"

commit_generated() {
  git add generated
  if git diff --staged --quiet; then
    return 1
  fi
  git commit -m "autogen: release [ci skip]"
}

if ! commit_generated; then
  echo "No changes to commit"
  exit 0
fi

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
  echo "Push rejected; regenerating the generated files from the new $BRANCH"
  if [ -z "$REGENERATE_COMMAND" ]; then
    echo "Error: PUBLISH_GENERATE_COMMAND is not set; refusing to publish a generated commit built from older inputs"
    exit 1
  fi
  git fetch origin "$BRANCH"
  git reset --hard "origin/$BRANCH"
  git clean -fdq -- generated
  if ! bash -c "$REGENERATE_COMMAND"; then
    echo "Error: regeneration from origin/$BRANCH failed; nothing was published"
    exit 1
  fi
  if ! commit_generated; then
    echo "Regenerated files match origin/$BRANCH; nothing to publish"
    exit 0
  fi
  attempt=$((attempt + 1))
done
