#!/bin/sh
set -eu

repo_root=$(CDPATH= cd -- "$(dirname -- "$0")/.." && pwd)
env_file=$repo_root/deploy/.env
check_only=false
if [ "$#" -gt 1 ]; then
  echo 'Usage: sh deploy/setup.sh [--check]' >&2
  exit 2
fi
if [ "${1:-}" = --check ]; then
  check_only=true
elif [ "$#" -eq 1 ]; then
  echo 'Usage: sh deploy/setup.sh [--check]' >&2
  exit 2
fi

fail() {
  printf 'setup: %s\n' "$1" >&2
  exit 1
}

config_value() {
  sed -n "s/^$1=//p" "$env_file" | tail -n 1 | tr -d '\r'
}

[ -f "$env_file" ] || fail 'create deploy/.env from deploy/.env.example and fill private credentials'
LOGICX_GIT_REF=${LOGICX_GIT_REF:-$(config_value LOGICX_GIT_REF)}
INSTALL_CRM=${INSTALL_CRM:-$(config_value INSTALL_CRM)}
INSTALL_HRMS=${INSTALL_HRMS:-$(config_value INSTALL_HRMS)}
INSTALL_INDIA_COMPLIANCE=${INSTALL_INDIA_COMPLIANCE:-$(config_value INSTALL_INDIA_COMPLIANCE)}
INSTALL_CRM=${INSTALL_CRM:-false}
INSTALL_HRMS=${INSTALL_HRMS:-false}
INSTALL_INDIA_COMPLIANCE=${INSTALL_INDIA_COMPLIANCE:-false}
[ -n "$LOGICX_GIT_REF" ] || fail 'set an explicit LOGICX_GIT_REF branch or tag in deploy/.env'
for flag in "$INSTALL_CRM" "$INSTALL_HRMS" "$INSTALL_INDIA_COMPLIANCE"; do
  case "$flag" in true|false) ;; *) fail 'INSTALL_CRM, INSTALL_HRMS, and INSTALL_INDIA_COMPLIANCE must be true or false';; esac
done
export LOGICX_GIT_REF INSTALL_CRM INSTALL_HRMS INSTALL_INDIA_COMPLIANCE

git check-ref-format "refs/heads/$LOGICX_GIT_REF" ||
  git check-ref-format "refs/tags/$LOGICX_GIT_REF" ||
  fail 'LOGICX_GIT_REF must be a valid branch or tag name'
if ! git ls-remote --exit-code https://github.com/CODEXSUN/logicx-app.git \
  "refs/heads/$LOGICX_GIT_REF" "refs/tags/$LOGICX_GIT_REF" >/dev/null 2>&1; then
  fail "GitHub ref '$LOGICX_GIT_REF' was not found or is not accessible"
fi

site_name=$(config_value FRAPPE_SITE_NAME)
sites_path=$(config_value FRAPPE_SITES_PATH)
logs_path=$(config_value FRAPPE_LOGS_PATH)
[ -n "$site_name" ] && [ -n "$sites_path" ] && [ -n "$logs_path" ] ||
  fail 'FRAPPE_SITE_NAME, FRAPPE_SITES_PATH, and FRAPPE_LOGS_PATH must be set'
for path in "$sites_path" "$logs_path"; do
  [ -d "$path" ] || fail "create $path owned by UID/GID 1000 before setup"
  [ -w "$path" ] || fail "Frappe UID 1000 must be able to write $path"
  [ -z "$(ls -A "$path")" ] || fail "existing data in $path; preserve it and inspect before setup"
done
[ ! -e "$sites_path/$site_name" ] || fail "site $site_name already exists; refusing to reinitialize it"

compose() {
  docker compose --project-directory "$repo_root/deploy" \
    --env-file "$env_file" -f "$repo_root/deploy/compose.yml" "$@"
}

compose config --quiet
for volume in lx-deploy-bench-data lx-deploy-mariadb-data lx-deploy-redis-data; do
  if docker volume inspect "$volume" >/dev/null 2>&1; then
    fail "volume $volume already exists; preserve it and inspect before setup"
  fi
done

if [ "$check_only" = true ]; then
  echo 'Preflight checks passed; no services were started.'
  exit 0
fi

compose build frappe
compose up -d --wait mariadb redis
compose --profile setup run --rm --no-deps bootstrap
compose --profile install run --rm --no-deps init
compose up -d frappe
compose ps
