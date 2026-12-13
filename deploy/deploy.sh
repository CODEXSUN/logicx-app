#!/usr/bin/env bash
set -euo pipefail

SCRIPT_DIR="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd -P)"
WORKSPACE_ROOT="$(cd -- "$SCRIPT_DIR/.." && pwd -P)"
ENV_FILE="$SCRIPT_DIR/.env"
COMPOSE_FILE="$SCRIPT_DIR/compose.yaml"

if [[ -f "$ENV_FILE" ]]; then
  set -a
  # shellcheck disable=SC1090
  source "$ENV_FILE"
  set +a
fi

PROJECT="logicx-app"
SITE="logicx.localhost"
DATABASE="${LOGICX_DB_NAME:-logicx_app_db}"
DB_USER="${LOGICX_DB_USER:-cx_app}"
PG_HOST="${LOGICX_DB_HOST:-cx-postgres}"
PG_PORT="${LOGICX_DB_PORT:-5432}"
CODEXSUN_ENV="${CODEXSUN_DEPLOY_ENV:-$HOME/cx/codexsun/deploy/.env}"
ADMIN_PASSWORD="${LOGICX_ADMIN_PASS:-}"
MARKER_KEY="__logicx_app_owner__"
LOGICX_REPO="${LOGICX_REPO:-$WORKSPACE_ROOT}"
PRIVATE_DIR="${LOGICX_PRIVATE_DIR:-$HOME/.cxship/logicx-app/private}"
BIND_ADDR="${LOGICX_LAN_BIND:-127.0.0.1}"
HOST_PORT="${LOGICX_LAN_PORT:-14445}"
CACHE_DB="${LOGICX_REDIS_CACHE_DB:-12}"
QUEUE_DB="${LOGICX_REDIS_QUEUE_DB:-13}"
ADMIN_EMAIL="${LOGICX_ADMIN_EMAIL:-admin@admin.com}"
CONFIG_FILE="$PRIVATE_DIR/logicx-install.json"
RUNTIME_ENV="$PRIVATE_DIR/runtime.env"
COMPOSE_ENV="$PRIVATE_DIR/compose.env"
BACKUP_DIR="$(dirname -- "$PRIVATE_DIR")/backups"

die() { printf 'logicx deploy: %s\n' "$1" >&2; exit 1; }
pass() { printf 'PASS  %s\n' "$1"; }
block() { printf 'BLOCK %s\n' "$1"; AUDIT_FAILED=1; }

valid_inputs() {
  [[ "$BIND_ADDR" == 127.0.0.1 ]] || die 'LOGICX_LAN_BIND must be 127.0.0.1 for this WSL-local deployment'
  [[ "$HOST_PORT" =~ ^[0-9]+$ ]] && (( HOST_PORT > 0 && HOST_PORT < 65536 )) || die 'LOGICX_LAN_PORT must be between 1 and 65535'
  [[ "$CACHE_DB" =~ ^[0-9]+$ && "$QUEUE_DB" =~ ^[0-9]+$ && "$CACHE_DB" != "$QUEUE_DB" ]] || die 'Redis cache and queue database numbers must be distinct non-negative integers'
  [[ "$ADMIN_EMAIL" =~ ^[^[:space:]@]+@[^[:space:]@]+$ ]] || die 'LOGICX_ADMIN_EMAIL must be an email address'
  [[ -n "$ADMIN_PASSWORD" ]] || die 'LOGICX_ADMIN_PASS must be set in deploy/.env'
  [[ "$DATABASE" =~ ^[a-z][a-z0-9_]*$ && "$DB_USER" =~ ^[a-z][a-z0-9_]*$ ]] || die 'LogicX PostgreSQL database and role must be valid identifiers'
  [[ "$PG_HOST" == cx-postgres && "$PG_PORT" == 5432 ]] || die 'LogicX must use cx-postgres:5432 from Codexsun deploy configuration'
  [[ -f "$CODEXSUN_ENV" ]] || die 'Codexsun deploy/.env is required for the shared PostgreSQL connection'
  [[ "$PRIVATE_DIR" == "$HOME"/.cxship/logicx-app/private ]] || die 'LOGICX_PRIVATE_DIR must be the WSL-native $HOME/.cxship/logicx-app/private path'
}

codexsun_pg_password() {
  local expected_host="$PG_HOST" expected_port="$PG_PORT" expected_user="$DB_USER"
  (
    set -a
    # shellcheck disable=SC1090
    source "$CODEXSUN_ENV"
    set +a
    [[ "${DB_HOST:-}" == "$expected_host" && "${DB_PORT:-}" == "$expected_port" && "${DB_USER:-}" == "$expected_user" && -n "${DB_PASSWORD:-}" ]] || exit 1
    printf '%s' "$DB_PASSWORD"
  )
}

pg_query() {
  docker exec -i cx-postgres sh -ec \
    'export PGPASSWORD="$POSTGRES_PASSWORD"; exec psql -X -v ON_ERROR_STOP=1 -h 127.0.0.1 -At -U "$POSTGRES_USER" -d postgres' \
    <<<"$1"
}

pg_database_query() {
  local database="$1" query="$2"
  docker exec -i cx-postgres sh -ec \
    'export PGPASSWORD="$POSTGRES_PASSWORD"; database="$1"; shift; exec psql -X -v ON_ERROR_STOP=1 -h 127.0.0.1 -At -U "$POSTGRES_USER" -d "$database"' \
    psql "$database" <<<"$query"
}

site_table_count() {
  pg_database_query "$DATABASE" \
    "SELECT count(*) FROM pg_class WHERE relnamespace = 'public'::regnamespace AND relkind IN ('r', 'p');"
}

reset_incomplete_database() {
  local installation
  installation="$(config_value installation)"
  verify_postgres
  pg_query_stdin <<SQL
DROP DATABASE $DATABASE WITH (FORCE);
CREATE DATABASE $DATABASE OWNER $DB_USER;
COMMENT ON DATABASE $DATABASE IS 'logicx-app:$installation';
SQL
}

redis_query() {
  local db="$1"; shift
  docker exec cx-redis sh -ec \
    'export REDISCLI_AUTH="$REDIS_PASSWORD"; db="$1"; shift; exec redis-cli --no-auth-warning --raw -n "$db" "$@"' \
    redis-cli "$db" "$@"
}

container_fact() {
  docker inspect --format "$1" "$2" 2>/dev/null
}

compose() {
  [[ -f "$COMPOSE_ENV" ]] || die 'LogicX private deployment record is missing; run audit before setup'
  docker compose --project-name "$PROJECT" --env-file "$COMPOSE_ENV" -f "$COMPOSE_FILE" "$@"
}

config_value() {
  python3 - "$CONFIG_FILE" "$1" <<'PY'
import json, sys
with open(sys.argv[1], encoding="utf-8") as source:
    value = json.load(source)[sys.argv[2]]
if not isinstance(value, str):
    raise SystemExit("invalid private installation config")
print(value)
PY
}

infra_container_check() {
  local name="$1" state health project network
  if ! docker inspect "$name" >/dev/null 2>&1; then
    block "$name is missing from WSL Docker"
    return
  fi
  state="$(container_fact '{{.State.Status}}' "$name" || true)"
  health="$(container_fact '{{if .State.Health}}{{.State.Health.Status}}{{else}}no-healthcheck{{end}}' "$name" || true)"
  project="$(container_fact '{{index .Config.Labels "com.docker.compose.project"}}' "$name" || true)"
  network="$(container_fact '{{range $name, $value := .NetworkSettings.Networks}}{{if eq $name "cx-network"}}attached{{end}}{{end}}' "$name" || true)"
  [[ "$state" == running ]] || { block "$name is not running"; return; }
  [[ "$health" == healthy ]] || { block "$name is not healthy"; return; }
  [[ "$project" == cx-infra ]] || { block "$name is not owned by the cx-infra Compose project"; return; }
  [[ "$network" == attached ]] || { block "$name is not attached to cx-network"; return; }
  pass "$name is healthy in cx-infra on cx-network"
}

app_resource_check() {
  local ids id owner name
  ids="$(docker ps -aq --filter "label=com.docker.compose.project=$PROJECT")"
  for id in $ids; do
    owner="$(container_fact '{{index .Config.Labels "io.logicx.owner"}}' "$id" || true)"
    [[ "$owner" == logicx-app ]] || { block 'an existing LogicX Compose container has a different owner'; return; }
  done
  for name in logicx-app-backend logicx-app-websocket logicx-app-queue-short logicx-app-queue-long logicx-app-scheduler logicx-app-proxy; do
    if docker inspect "$name" >/dev/null 2>&1; then
      owner="$(container_fact '{{index .Config.Labels "io.logicx.owner"}}' "$name" || true)"
      [[ "$owner" == logicx-app ]] || { block "$name already exists with a different owner"; return; }
    fi
  done
  pass 'existing LogicX container names are absent or owned by this deployment'
}

volume_check() {
  local name owner
  for name in logicx-app_sites logicx-app_logs; do
    if docker volume inspect "$name" >/dev/null 2>&1; then
      owner="$(docker volume inspect --format '{{index .Labels "io.logicx.owner"}}' "$name" 2>/dev/null || true)"
      [[ "$owner" == logicx-app ]] || { block "$name exists with a different owner"; return; }
    fi
  done
  pass 'LogicX persistent volume names are absent or owned by this deployment'
}

audit() {
  AUDIT_FAILED=0
  printf 'LogicX WSL deployment audit\n'
  if [[ "$(uname -r 2>/dev/null | tr '[:upper:]' '[:lower:]')" == *microsoft* ]]; then pass 'running inside WSL2'; else block 'run this script inside the Ubuntu WSL2 distribution'; fi
  if command -v docker >/dev/null 2>&1 && docker info >/dev/null 2>&1; then pass 'Docker daemon is available'; else block 'WSL Docker daemon is unavailable'; fi
  if docker compose version >/dev/null 2>&1; then pass 'Docker Compose v2 is available'; else block 'Docker Compose v2 is required'; fi
  if command -v python3 >/dev/null 2>&1; then pass 'Python 3 is available for private config generation'; else block 'Python 3 is required'; fi
  if [[ -d "$LOGICX_REPO/.container" && -f "$SCRIPT_DIR/Dockerfile" && -f "$LOGICX_REPO/.container/lan_init.py" ]]; then
    pass "LogicX source is present at $LOGICX_REPO"
  else block 'LogicX source or its WSL build files are missing'; fi
  if git -C "$LOGICX_REPO" rev-parse --verify HEAD >/dev/null 2>&1; then
    if [[ -z "$(git -C "$LOGICX_REPO" status --porcelain 2>/dev/null)" ]]; then pass 'LogicX source checkout is clean'; else block 'LogicX source checkout has pending changes; finalize and commit it before building'; fi
  else block 'LogicX source is not a Git checkout'; fi
  if [[ "$PRIVATE_DIR" == "$HOME"/.cxship/logicx-app/private ]]; then pass 'private config and backups use the WSL Linux filesystem'; else block 'private config must stay under $HOME/.cxship'; fi
  if docker network inspect cx-network >/dev/null 2>&1; then pass 'shared cx-network exists'; else block 'cx-network is missing'; fi

  infra_container_check cx-postgres
  infra_container_check cx-redis
  if docker inspect cx-postgres >/dev/null 2>&1 && [[ "$(container_fact '{{.State.Running}}' cx-postgres || true)" == true ]]; then
    local version role database codexsun_password active_password
    version="$(pg_query 'SHOW server_version;' 2>/dev/null || true)"
    if [[ "$version" == 19.* ]]; then pass "cx-postgres reports PostgreSQL $version"; else block 'cx-postgres did not report the expected PostgreSQL 19 server'; fi
    role="$(pg_query "SELECT coalesce((rolcanlogin AND (rolcreatedb OR rolsuper))::text, '-') FROM pg_roles WHERE rolname='$DB_USER';" 2>/dev/null || true)"
    database="$(pg_query "SELECT coalesce(pg_get_userbyid(datdba)||':'||coalesce(shobj_description(oid, 'pg_database'), '-'), '-') FROM pg_database WHERE datname='$DATABASE';" 2>/dev/null || true)"
    codexsun_password="$(codexsun_pg_password 2>/dev/null || true)"
    active_password="$(docker exec cx-postgres printenv POSTGRES_PASSWORD 2>/dev/null || true)"
    if [[ -n "$codexsun_password" && "$codexsun_password" == "$active_password" ]]; then pass 'Codexsun deploy PostgreSQL credentials match cx-postgres'; else block 'Codexsun deploy PostgreSQL configuration does not match cx-postgres'; fi
    [[ "$role" == true ]] || block "$DB_USER is unavailable or lacks database-creation privilege"
    if [[ -f "$CONFIG_FILE" ]]; then
      local installation expected
      installation="$(config_value installation 2>/dev/null || true)"
      expected="logicx-app:$installation"
      [[ -n "$installation" && ( -z "$database" || "$database" == "$DB_USER:$expected" ) ]] || block 'existing LogicX database does not match the private installation record'
    elif [[ -z "$database" ]]; then
      pass "$DATABASE is available for creation, owned by existing role $DB_USER"
    else block "$DATABASE already exists without a matching private owner record"; fi
  else block 'cannot audit the LogicX PostgreSQL resources until cx-postgres is running'; fi

  if docker inspect cx-redis >/dev/null 2>&1 && [[ "$(container_fact '{{.State.Running}}' cx-redis || true)" == true ]]; then
    local db owner size installation
    installation=""
    [[ ! -f "$CONFIG_FILE" ]] || installation="$(config_value installation 2>/dev/null || true)"
    for db in "$CACHE_DB" "$QUEUE_DB"; do
      owner="$(redis_query "$db" GET "$MARKER_KEY" 2>/dev/null || true)"
      size="$(redis_query "$db" DBSIZE 2>/dev/null || true)"
      if [[ -n "$installation" ]]; then
        [[ "$owner" == "$installation" ]] || block "cx-redis database $db has no matching LogicX owner marker"
      elif [[ -z "$owner" && "$size" == 0 ]]; then
        pass "cx-redis database $db is empty and available"
      else block "cx-redis database $db is occupied; no data will be cleared"; fi
    done
  fi

  local port_output
  if command -v ss >/dev/null 2>&1; then
    port_output="$(ss -Hln "sport = :$HOST_PORT" 2>/dev/null || true)"
    if [[ -z "$port_output" ]] || [[ -f "$CONFIG_FILE" && "$port_output" == *"127.0.0.1:$HOST_PORT"* ]]; then
      pass "loopback port $HOST_PORT is available or belongs to the existing LogicX target"
    else block "loopback port $HOST_PORT is occupied"; fi
  else block 'ss is required to audit the selected host port'; fi
  app_resource_check
  volume_check
  printf 'Target: project=%s site=%s PostgreSQL=%s:%s/%s user=%s Redis DBs=%s,%s URL=http://localhost:%s\n' \
    "$PROJECT" "$SITE" "$PG_HOST" "$PG_PORT" "$DATABASE" "$DB_USER" "$CACHE_DB" "$QUEUE_DB" "$HOST_PORT"
  printf 'Admin login identity: %s (password is loaded from deploy/.env and never printed)\n' "$ADMIN_EMAIL"
  (( AUDIT_FAILED == 0 )) || return 1
}

write_private_config() {
  install -d -m 700 "$PRIVATE_DIR"
  chmod 700 "$PRIVATE_DIR"
  local db_password
  db_password="$(codexsun_pg_password)" || die 'Could not read PostgreSQL credentials from Codexsun deploy/.env'
  LOGICX_ADMIN_EMAIL="$ADMIN_EMAIL" LOGICX_ADMIN_PASSWORD="$ADMIN_PASSWORD" \
    LOGICX_DATABASE="$DATABASE" LOGICX_DATABASE_USER="$DB_USER" LOGICX_DATABASE_PASSWORD="$db_password" \
    LOGICX_DATABASE_HOST="$PG_HOST" LOGICX_DATABASE_PORT="$PG_PORT" \
    LOGICX_CACHE_DB="$CACHE_DB" LOGICX_QUEUE_DB="$QUEUE_DB" \
    LOGICX_PRIVATE_BIND="$BIND_ADDR" LOGICX_PRIVATE_PORT="$HOST_PORT" \
    python3 - "$CONFIG_FILE" "$RUNTIME_ENV" <<'PY'
import json, os, secrets, sys, uuid
config_path, env_path = sys.argv[1:]
installation = str(uuid.uuid4())
config = {
    "installation": installation,
    "database": os.environ["LOGICX_DATABASE"],
    "database_user": os.environ["LOGICX_DATABASE_USER"],
    "database_password": os.environ["LOGICX_DATABASE_PASSWORD"],
    "database_host": os.environ["LOGICX_DATABASE_HOST"],
    "database_port": int(os.environ["LOGICX_DATABASE_PORT"]),
    "redis_user": "logicx_app_" + uuid.uuid4().hex[:8],
    "redis_password": secrets.token_hex(32),
    "redis_cache_db": int(os.environ["LOGICX_CACHE_DB"]),
    "redis_queue_db": int(os.environ["LOGICX_QUEUE_DB"]),
    "admin_email": os.environ["LOGICX_ADMIN_EMAIL"],
    "admin_password": os.environ["LOGICX_ADMIN_PASSWORD"],
    "site": "logicx.localhost",
}
fd = os.open(config_path, os.O_WRONLY | os.O_CREAT | os.O_EXCL, 0o600)
with os.fdopen(fd, "w", encoding="utf-8") as target:
    json.dump(config, target, indent=2)
    target.write("\n")
with open(env_path, "x", encoding="utf-8") as target:
    target.write(f"LOGICX_REDIS_CACHE_DB={config['redis_cache_db']}\n")
    target.write(f"LOGICX_REDIS_QUEUE_DB={config['redis_queue_db']}\n")
    target.write(f"LOGICX_LAN_BIND={os.environ['LOGICX_PRIVATE_BIND']}\n")
    target.write(f"LOGICX_LAN_PORT={os.environ['LOGICX_PRIVATE_PORT']}\n")
os.chmod(env_path, 0o600)
PY
}

write_compose_env() {
  local commit="$1" image="logicx-app:$1"
  printf 'LOGICX_IMAGE=%s\nLOGICX_REPO=%s\nLOGICX_PRIVATE_DIR=%s\nLOGICX_LAN_BIND=%s\nLOGICX_LAN_PORT=%s\n' \
    "$image" "$LOGICX_REPO" "$PRIVATE_DIR" "$BIND_ADDR" "$HOST_PORT" >"$COMPOSE_ENV"
  chmod 600 "$COMPOSE_ENV"
  printf '%s\n' "$commit" >"$PRIVATE_DIR/source-commit"
  chmod 600 "$PRIVATE_DIR/source-commit"
}

prepare_postgres() {
  local installation marker role_available db_owner
  installation="$(config_value installation)"
  marker="logicx-app:$installation"
  role_available="$(pg_query "SELECT coalesce((rolcanlogin AND (rolcreatedb OR rolsuper))::text, '-') FROM pg_roles WHERE rolname='$DB_USER';")"
  [[ "$role_available" == true ]] || die "shared PostgreSQL role $DB_USER is missing or cannot create databases"
  db_owner="$(pg_query "SELECT coalesce(pg_get_userbyid(datdba)||':'||coalesce(shobj_description(oid, 'pg_database'), '-'), '-') FROM pg_database WHERE datname='$DATABASE';")"
  if [[ -z "$db_owner" ]]; then
    pg_query_stdin <<SQL
CREATE DATABASE $DATABASE OWNER $DB_USER;
COMMENT ON DATABASE $DATABASE IS '$marker';
SQL
  elif [[ "$db_owner" != "$DB_USER:$marker" ]]; then
    die 'PostgreSQL database has a different owner; it was left untouched'
  fi
}

pg_query_stdin() {
  docker exec -i cx-postgres sh -ec \
    'export PGPASSWORD="$POSTGRES_PASSWORD"; exec psql -X -v ON_ERROR_STOP=1 -h 127.0.0.1 -U "$POSTGRES_USER" -d postgres'
}

prepare_redis() {
  local installation user password hash db owner size
  installation="$(config_value installation)"
  user="$(config_value redis_user)"
  password="$(config_value redis_password)"
  hash="$(python3 -c 'import hashlib,sys;print(hashlib.sha256(sys.argv[1].encode()).hexdigest())' "$password")"
  for db in "$CACHE_DB" "$QUEUE_DB"; do
    owner="$(redis_query "$db" GET "$MARKER_KEY")"
    size="$(redis_query "$db" DBSIZE)"
    if [[ -n "$owner" && "$owner" != "$installation" ]]; then die "Redis DB $db belongs to another installation; it was left untouched"; fi
    if [[ -z "$owner" && "$size" != 0 ]]; then die "Redis DB $db contains data; it was left untouched"; fi
    [[ -n "$owner" ]] || redis_query "$db" SET "$MARKER_KEY" "$installation" NX >/dev/null
  done
  redis_query 0 ACL SETUSER "$user" reset on "#$hash" '~*' '&*' \
    +@read +@write +@string +@hash +@list +@set +@sortedset +@stream +@scripting +@connection +@pubsub \
    -@admin -@dangerous -flushdb -flushall -swapdb -migrate -restore +keys '+client|list' +@transaction -select "+select|$CACHE_DB" "+select|$QUEUE_DB" >/dev/null
  for db in "$CACHE_DB" "$QUEUE_DB"; do
    [[ "$(redis_query 0 ACL DRYRUN "$user" SELECT "$db")" == OK ]] || die "Redis account cannot select DB $db"
  done
  [[ "$(redis_query 0 ACL DRYRUN "$user" KEYS '*')" == OK ]] || die 'Redis account cannot inspect cache keys'
  [[ "$(redis_query 0 ACL DRYRUN "$user" MULTI)" == OK ]] || die 'Redis account cannot start transactions'
  [[ "$(redis_query 0 ACL DRYRUN "$user" EXEC)" == OK ]] || die 'Redis account cannot execute transactions'
  [[ "$(redis_query 0 ACL DRYRUN "$user" CLIENT LIST)" == OK ]] || die 'Redis account cannot list its Redis clients'
  if [[ "$(redis_query 0 ACL DRYRUN "$user" SELECT 0 2>/dev/null || true)" == OK ]]; then
    die 'Redis account can select an unreserved database'
  fi
}

verify_postgres() {
  local installation expected db_owner
  installation="$(config_value installation)"
  expected="logicx-app:$installation"
  db_owner="$(pg_query "SELECT coalesce(pg_get_userbyid(datdba)||':'||coalesce(shobj_description(oid, 'pg_database'), '-'), '-') FROM pg_database WHERE datname='$DATABASE';")"
  [[ "$db_owner" == "$DB_USER:$expected" ]] || die 'PostgreSQL database ownership marker does not match this installation'
}

verify_redis() {
  local installation user db owner
  installation="$(config_value installation)"
  user="$(config_value redis_user)"
  for db in "$CACHE_DB" "$QUEUE_DB"; do
    owner="$(redis_query "$db" GET "$MARKER_KEY")"
    [[ "$owner" == "$installation" ]] || die "Redis DB $db owner marker does not match this installation"
    [[ "$(redis_query 0 ACL DRYRUN "$user" SELECT "$db")" == OK ]] || die "Redis account cannot select DB $db"
  done
  [[ "$(redis_query 0 ACL DRYRUN "$user" SELECT 0 2>/dev/null || true)" != OK ]] || die 'Redis account can select an unreserved database'
}

ensure_app_ownership() {
  app_resource_check
  volume_check
}

health_check() {
  local container state health
  for container in logicx-app-backend logicx-app-websocket logicx-app-queue-short logicx-app-queue-long logicx-app-scheduler logicx-app-proxy; do
    state="$(container_fact '{{.State.Status}}' "$container" || true)"
    [[ "$state" == running ]] || die "$container is not running"
    if [[ "$container" == logicx-app-backend || "$container" == logicx-app-proxy ]]; then
      health="$(container_fact '{{if .State.Health}}{{.State.Health.Status}}{{else}}none{{end}}' "$container" || true)"
      [[ "$health" == healthy ]] || die "$container is not healthy"
    fi
  done
}

verify() {
  [[ -f "$CONFIG_FILE" && -f "$COMPOSE_ENV" ]] || die 'private LogicX installation state is missing'
  infra_container_check cx-postgres
  infra_container_check cx-redis
  ensure_app_ownership
  verify_postgres
  verify_redis
  health_check
  local installed response
  installed="$(compose exec -T backend bench --site "$SITE" list-apps 2>/dev/null | tr '\n\t' '  ')" || die 'Bench app list verification failed'
  for app in frappe erpnext logicx_app; do [[ " $installed " == *" $app "* ]] || die "Required app is missing: $app"; done
  response="$(curl --silent --show-error --fail --max-time 10 "http://$BIND_ADDR:$HOST_PORT/api/method/ping" 2>/dev/null)" || die 'LogicX proxy health endpoint did not respond'
  [[ -n "$response" ]] || die 'LogicX proxy returned an empty ping response'
  printf 'LogicX WSL deployment verified at http://localhost:%s/logicx-app\n' "$HOST_PORT"
}

start_services() {
  compose up -d --no-build --wait backend websocket queue-short queue-long scheduler
  compose up -d --no-build --wait --force-recreate proxy
}

setup() {
  local installed install_complete site_marker table_count app
  audit || die 'audit has blockers; no deployment resources were changed'
  mkdir -p -- "$PRIVATE_DIR"
  chmod 700 "$PRIVATE_DIR"
  if [[ ! -f "$CONFIG_FILE" ]]; then write_private_config; fi
  chmod 600 "$CONFIG_FILE" "$RUNTIME_ENV"
  write_compose_env "$(git -C "$LOGICX_REPO" rev-parse --short=12 HEAD)"
  prepare_postgres
  prepare_redis
  compose config --quiet
  compose build backend
  install_complete=false
  if compose run --rm --no-deps --entrypoint /bin/bash backend -lc "test -d sites/$SITE" >/dev/null 2>&1; then
    installed="$(compose run --rm --no-deps --entrypoint /bin/bash backend -lc "bench --site '$SITE' list-apps" 2>/dev/null | tr '\n\t' '  ' || true)"
    install_complete=true
    for app in frappe erpnext logicx_app; do [[ " $installed " == *" $app "* ]] || install_complete=false; done
    if [[ "$install_complete" != true ]]; then
      site_marker="$(compose run --rm --no-deps --entrypoint /bin/bash backend -lc "cat 'sites/$SITE/.logicx-init-incomplete' 2>/dev/null || true")"
      [[ "$site_marker" == "$(config_value installation)" ]] || die 'incomplete site has no matching LogicX marker; it was left untouched'
      reset_incomplete_database
      compose run --rm --no-deps --entrypoint /bin/bash backend -lc "rm -rf -- 'sites/$SITE'"
    else
      printf 'Existing fully installed Frappe site found; initial installer was skipped.\n'
    fi
  fi
  if [[ "$install_complete" != true ]]; then
    table_count="$(site_table_count)"
    [[ "$table_count" == 0 ]] || die 'PostgreSQL database contains tables without a complete site; it was left untouched'
    compose --profile install run --rm --no-deps site-init
  fi
  start_services
  verify
  printf 'Container names: logicx-app-backend, logicx-app-websocket, logicx-app-queue-short, logicx-app-queue-long, logicx-app-scheduler, logicx-app-proxy\n'
  printf 'Private admin config: %s (password is not printed)\n' "$CONFIG_FILE"
}

start() {
  [[ -f "$CONFIG_FILE" ]] || die 'run setup first'
  infra_container_check cx-postgres
  infra_container_check cx-redis
  ensure_app_ownership
  prepare_postgres
  prepare_redis
  start_services
  verify
}

stop() {
  [[ -f "$COMPOSE_ENV" ]] || die 'LogicX private deployment record is missing'
  ensure_app_ownership
  compose stop
}

backup() {
  [[ -f "$CONFIG_FILE" ]] || die 'run setup first'
  ensure_app_ownership
  infra_container_check cx-postgres
  verify_postgres
  mkdir -p -- "$BACKUP_DIR"
  chmod 700 "$BACKUP_DIR"
  local stamp dump sites
  stamp="$(date -u +%Y%m%dT%H%M%SZ)"
  dump="$BACKUP_DIR/logicx-$stamp.dump"
  sites="$BACKUP_DIR/logicx-$stamp-sites.tar.gz"
  docker exec cx-postgres sh -ec \
    'export PGPASSWORD="$POSTGRES_PASSWORD"; exec pg_dump -Fc --no-owner -U "$POSTGRES_USER" -d "$1"' \
    pg_dump "$DATABASE" >"$dump"
  chmod 600 "$dump"
  docker run --rm -v logicx-app_sites:/data:ro -v "$BACKUP_DIR:/backup" alpine:3.23 \
    tar -czf "/backup/$(basename "$sites")" -C /data .
  chmod 600 "$sites"
  printf 'LogicX backup written under %s (database and sites files; credentials omitted).\n' "$BACKUP_DIR"
}

valid_inputs
command_name="${1:-audit}"
case "$command_name" in
  audit)
    audit || exit 1
    ;;
  setup)
    setup
    ;;
  start)
    start
    ;;
  stop)
    stop
    ;;
  verify)
    verify
    ;;
  backup)
    backup
    ;;
  *) die 'usage: deploy.sh audit|setup|start|stop|verify|backup' ;;
esac
