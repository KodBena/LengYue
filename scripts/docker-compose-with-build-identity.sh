#!/usr/bin/env bash
# Build Docker images with the exact source provenance needed by
# backend/scripts/backup_restore.py. The backend image intentionally
# omits .git and the frontend source tree, so this wrapper transfers
# their immutable build identity/version as build arguments.
set -euo pipefail

repo_root="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")/.." && pwd)"

commit="$(git -C "$repo_root" rev-parse --verify HEAD)"
if branch="$(git -C "$repo_root" symbolic-ref --quiet --short HEAD)"; then
  kind="branch"
  export LENGYUE_BUILD_BRANCH="$branch"
else
  symbolic_status=$?
  if [[ "$symbolic_status" -eq 1 ]]; then
    kind="detached"
    export LENGYUE_BUILD_BRANCH=""
  else
    printf 'Unable to determine Git HEAD attachment (status %s).\n' "$symbolic_status" >&2
    exit 1
  fi
fi

if [[ -z "$(git -C "$repo_root" status --porcelain --untracked-files=normal)" ]]; then
  dirty="false"
else
  dirty="true"
fi

workspace_schema="$(
  sed -nE \
    's/^[[:space:]]*export const CURRENT_SCHEMA_VERSION[[:space:]]*=[[:space:]]*([0-9]+);.*$/\1/p' \
    "$repo_root/frontend/src/store/migrations.ts"
)"
if [[ ! "$workspace_schema" =~ ^[1-9][0-9]*$ ]]; then
  printf 'Unable to determine frontend CURRENT_SCHEMA_VERSION.\n' >&2
  exit 1
fi

export LENGYUE_BUILD_KIND="$kind"
export LENGYUE_BUILD_COMMIT="$commit"
export LENGYUE_BUILD_DIRTY="$dirty"
export LENGYUE_WORKSPACE_SCHEMA_VERSION="$workspace_schema"

exec docker compose --project-directory "$repo_root" "$@"
