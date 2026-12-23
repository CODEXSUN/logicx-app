#!/bin/sh
set -eu

repo_root=$(CDPATH= cd -- "$(dirname -- "$0")/.." && pwd)
env_file=$repo_root/deploy/.env
check_only=false
verify_only=false
if [ "$#" -gt 1 ]; then
  echo 'Usage: sh deploy/setup.sh [--check|--verify]' >&2
  exit 2
fi
if [ "${1:-}" = --check ]; then
  check_only=true
elif [ "${1:-}" = --verify ]; then
  verify_only=true
elif [ "$#" -eq 1 ]; then
  echo 'Usage: sh deploy/setup.sh [--check|--verify]' >&2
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
if [ "$verify_only" = false ]; then
  [ -n "$LOGICX_GIT_REF" ] || fail 'set an explicit LOGICX_GIT_REF branch or tag in deploy/.env'
fi
for flag in "$INSTALL_CRM" "$INSTALL_HRMS" "$INSTALL_INDIA_COMPLIANCE"; do
  case "$flag" in true|false) ;; *) fail 'INSTALL_CRM, INSTALL_HRMS, and INSTALL_INDIA_COMPLIANCE must be true or false';; esac
done
export LOGICX_GIT_REF INSTALL_CRM INSTALL_HRMS INSTALL_INDIA_COMPLIANCE

if [ "$verify_only" = false ]; then
  git check-ref-format "refs/heads/$LOGICX_GIT_REF" ||
    git check-ref-format "refs/tags/$LOGICX_GIT_REF" ||
    fail 'LOGICX_GIT_REF must be a valid branch or tag name'
  if ! git -C /tmp ls-remote --exit-code https://github.com/CODEXSUN/logicx-app.git \
    "refs/heads/$LOGICX_GIT_REF" "refs/tags/$LOGICX_GIT_REF" >/dev/null 2>&1; then
    fail "GitHub ref '$LOGICX_GIT_REF' was not found or is not accessible"
  fi

  site_name=$(config_value FRAPPE_SITE_NAME)
  frappe_db_name=$(config_value FRAPPE_DB_NAME)
  mariadb_database=$(config_value MARIADB_DATABASE)
  sites_path=$(config_value FRAPPE_SITES_PATH)
  logs_path=$(config_value FRAPPE_LOGS_PATH)
  [ -n "$site_name" ] && [ -n "$sites_path" ] && [ -n "$logs_path" ] ||
    fail 'FRAPPE_SITE_NAME, FRAPPE_SITES_PATH, and FRAPPE_LOGS_PATH must be set'
  frappe_db_name=${frappe_db_name:-logicx_app_db}
  mariadb_database=${mariadb_database:-logicx_app_db}
  [ "$frappe_db_name" = "$mariadb_database" ] ||
    fail 'FRAPPE_DB_NAME must match MARIADB_DATABASE'
  for path in "$sites_path" "$logs_path"; do
    [ -d "$path" ] || fail "create $path owned by UID/GID 1000 before setup"
    [ -w "$path" ] || fail "Frappe UID 1000 must be able to write $path"
    [ -z "$(ls -A "$path")" ] || fail "existing data in $path; preserve it and inspect before setup"
  done
  [ ! -e "$sites_path/$site_name" ] || fail "site $site_name already exists; refusing to reinitialize it"
fi

compose() {
  docker compose --project-directory "$repo_root/deploy" \
    --env-file "$env_file" -f "$repo_root/deploy/compose.yml" "$@"
}

runtime_failure() {
  printf 'setup: runtime verification failed: %s\n' "$1" >&2
  compose ps >&2 || true
  printf 'Inspect local logs with: docker compose --project-directory deploy --env-file deploy/.env -f deploy/compose.yml logs --tail=100 frappe mariadb redis\n' >&2
  exit 1
}

verify_runtime() {
  site_name=$(config_value FRAPPE_SITE_NAME)
  bind_address=$(config_value FRAPPE_BIND_ADDRESS)
  http_port=$(config_value FRAPPE_HTTP_PORT)
  socketio_port=$(config_value FRAPPE_SOCKETIO_HOST_PORT)
  bind_address=${bind_address:-127.0.0.1}
  http_port=${http_port:-4445}
  socketio_port=${socketio_port:-9001}
  [ "$bind_address" != 0.0.0.0 ] || bind_address=127.0.0.1

  if ! ping_response=$(curl --retry 4 --retry-all-errors --retry-delay 2 --max-time 10 -fsS -H "Host: $site_name" \
    "http://$bind_address:$http_port/api/method/ping"); then
    runtime_failure 'Frappe ping request failed'
  fi
  printf '%s' "$ping_response" | grep -qi pong || runtime_failure 'Frappe ping returned no pong'

  if ! page_status=$(curl --retry 4 --retry-all-errors --retry-delay 2 --max-time 10 -fsS -o /dev/null -w '%{http_code}' \
    -H "Host: $site_name" "http://$bind_address:$http_port/logicx-app"); then
    runtime_failure 'LogicX page request failed'
  fi
  case "$page_status" in 2??|3??) ;; *) runtime_failure "LogicX page returned HTTP $page_status";; esac
  if ! asset_html=$(curl --retry 4 --retry-all-errors --retry-delay 2 --max-time 10 -fsS -H "Host: $site_name" \
    "http://$bind_address:$http_port/assets/logicx_app/frontend/index.html"); then
    runtime_failure 'LogicX frontend entry asset could not be loaded'
  fi
  printf '%s' "$asset_html" | grep -q '/assets/logicx_app/frontend/assets/' ||
    runtime_failure 'LogicX frontend entry asset has no built app bundle reference'
  bundle_urls=$(printf '%s\n' "$asset_html" | grep -oE '/assets/logicx_app/frontend/assets/[^" ]+\.(js|css)' | sort -u || true)
  printf '%s\n' "$bundle_urls" | grep -q '\.js$' || runtime_failure 'LogicX frontend JS bundle reference is missing'
  printf '%s\n' "$bundle_urls" | grep -q '\.css$' || runtime_failure 'LogicX frontend CSS bundle reference is missing'
  for asset in $bundle_urls; do
    curl --retry 4 --retry-all-errors --retry-delay 2 --max-time 10 -fsS -o /dev/null \
      -H "Host: $site_name" "http://$bind_address:$http_port$asset" ||
      runtime_failure "LogicX frontend bundle failed: $asset"
  done

  if ! apps=$(compose exec -T frappe bench --site "$site_name" list-apps); then
    runtime_failure 'could not read the installed app list'
  fi
  has_app() {
    printf '%s\n' "$apps" | grep -Eq "(^|[[:space:]])$1([[:space:]]|$)"
  }
  for app in frappe erpnext logicx_app; do
    has_app "$app" || runtime_failure "required app $app is missing"
  done
  for pair in "crm:$INSTALL_CRM" "hrms:$INSTALL_HRMS" "india_compliance:$INSTALL_INDIA_COMPLIANCE"; do
    app=${pair%%:*}
    enabled=${pair#*:}
    if [ "$enabled" = true ]; then
      has_app "$app" || runtime_failure "enabled app $app is missing"
    elif has_app "$app"; then
      runtime_failure "disabled app $app is unexpectedly installed"
    fi
  done

  if ! socket_response=$(curl --retry 4 --retry-all-errors --retry-delay 2 --max-time 10 -fsS \
    "http://$bind_address:$socketio_port/socket.io/?EIO=4&transport=polling"); then
    runtime_failure 'Socket.IO polling request failed'
  fi
  printf '%s' "$socket_response" | grep -q '"sid"' ||
    runtime_failure 'Socket.IO response did not contain a polling handshake'
}

if [ "$verify_only" = true ]; then
  verify_runtime
  echo 'Runtime verification passed; no services or data were changed.'
  exit 0
fi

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
compose up -d --wait frappe || runtime_failure 'Frappe did not become healthy'
verify_runtime
compose ps
