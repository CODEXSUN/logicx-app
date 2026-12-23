#!/bin/sh
set -eu

repo_root=$(CDPATH= cd -- "$(dirname -- "$0")/.." && pwd)
app_repo=https://github.com/CODEXSUN/logicx-app.git
app_path=${LOGICX_APP_PATH:-}
if [ -z "$app_path" ]; then
  app_path=$(sed -n 's/^LOGICX_APP_PATH=//p' "$repo_root/deploy/.env" 2>/dev/null | tail -n 1)
fi
app_path=${app_path:-/home/sundar/logicx/logicx-app}
export LOGICX_APP_PATH=$app_path

compose() {
  docker compose --project-directory "$repo_root/deploy" \
    --env-file "$repo_root/deploy/.env" \
    -f "$repo_root/deploy/compose.yml" "$@"
}

fail() {
  printf 'setup: %s\n' "$1" >&2
  exit 1
}

[ -f "$repo_root/deploy/.env" ] || fail 'create deploy/.env from deploy/.env.example and fill credentials privately'
[ -n "${LOGICX_GIT_REF:-}" ] || fail 'set LOGICX_GIT_REF to an explicit GitHub branch or tag'
git check-ref-format "refs/heads/$LOGICX_GIT_REF" ||
  git check-ref-format "refs/tags/$LOGICX_GIT_REF" ||
  fail 'LOGICX_GIT_REF must be a valid branch or tag name'

if ! git ls-remote --exit-code "$app_repo" \
  "refs/heads/$LOGICX_GIT_REF" "refs/tags/$LOGICX_GIT_REF" >/dev/null 2>&1; then
  fail "GitHub ref '$LOGICX_GIT_REF' was not found or is not accessible at $app_repo"
fi

compose config --quiet

if [ -d "$app_path/.git" ]; then
  origin=$(git -C "$app_path" remote get-url origin) || fail "cannot read Git origin in $app_path"
  [ "$origin" = "$app_repo" ] || fail "existing checkout at $app_path has a different Git origin"
  [ -z "$(git -C "$app_path" status --porcelain)" ] || fail "existing checkout at $app_path has local changes"
  git -C "$app_path" fetch --depth 1 origin "$LOGICX_GIT_REF"
  git -C "$app_path" checkout --detach FETCH_HEAD
elif [ -e "$app_path" ]; then
  [ -d "$app_path" ] && [ -z "$(ls -A "$app_path")" ] || fail "existing path $app_path is not an empty directory or expected checkout"
  rmdir "$app_path"
  git clone --depth 1 --branch "$LOGICX_GIT_REF" "$app_repo" "$app_path"
else
  mkdir -p "$(dirname -- "$app_path")"
  git clone --depth 1 --branch "$LOGICX_GIT_REF" "$app_repo" "$app_path"
fi

printf 'Using LogicX checkout %s at %s\n' "$app_repo" "$(git -C "$app_path" rev-parse --short HEAD)"
compose build frappe
compose up -d --wait mariadb redis
compose --profile install run --rm --no-deps init
compose run --rm --no-deps frappe bench build --app logicx_app
compose up -d frappe
compose ps
