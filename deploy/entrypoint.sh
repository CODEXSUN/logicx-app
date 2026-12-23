#!/bin/sh
set -eu

bench_dir=/home/frappe/logicx-data/frappe-bench
state_file=$bench_dir/.logicx-managed-install
[ -n "${LOGICX_GIT_REF:-}" ] || { echo 'LOGICX_GIT_REF must name an explicit GitHub branch or tag' >&2; exit 1; }

for flag in "$INSTALL_CRM" "$INSTALL_HRMS" "$INSTALL_INDIA_COMPLIANCE"; do
  case "$flag" in true|false) ;; *) echo 'Optional app settings must be true or false' >&2; exit 1;; esac
done

expected_state=$(printf '%s\n' \
  "frappe=$FRAPPE_GIT_REF" \
  "erpnext=$ERPNEXT_GIT_REF" \
  "logicx=$LOGICX_GIT_REF" \
  "crm=$INSTALL_CRM:$CRM_GIT_REF" \
  "hrms=$INSTALL_HRMS:$HRMS_GIT_REF" \
  "india_compliance=$INSTALL_INDIA_COMPLIANCE:$INDIA_COMPLIANCE_GIT_REF")

if [ -f "$state_file" ]; then
  current_state=$(cat "$state_file")
  [ "$current_state" = "$expected_state" ] || {
    echo 'Bench source refs or optional app settings changed; inspect existing site data and use an explicit migration plan' >&2
    exit 1
  }
else
  if [ -e "$bench_dir" ]; then
    echo 'Existing or partial Bench data has no LogicX install marker; preserve it and inspect manually' >&2
    exit 1
  fi

  # Bench clones the matching v16 branch, then each framework app is moved to its immutable commit pin.
  bench init --no-rollback --no-backups --skip-redis-config-generation --skip-assets \
    --frappe-branch version-16 "$bench_dir"
  git -C "$bench_dir/apps/frappe" fetch --depth 1 origin "$FRAPPE_GIT_REF"
  git -C "$bench_dir/apps/frappe" checkout --detach "$FRAPPE_GIT_REF"
  cd "$bench_dir"

  fetch_pinned_app() {
    app=$1 repo=$2 branch=$3 pin=$4
    bench get-app "$app" "$repo" --branch "$branch" --skip-assets
    git -C "apps/$app" fetch --depth 1 origin "$pin"
    git -C "apps/$app" checkout --detach "$pin"
  }

  fetch_pinned_app erpnext https://github.com/frappe/erpnext.git version-16 "$ERPNEXT_GIT_REF"
  bench get-app logicx_app https://github.com/CODEXSUN/logicx-app.git \
    --branch "$LOGICX_GIT_REF" --skip-assets
  if [ "$INSTALL_CRM" = true ]; then
    fetch_pinned_app crm https://github.com/frappe/crm.git version-16 "$CRM_GIT_REF"
  fi
  if [ "$INSTALL_HRMS" = true ]; then
    fetch_pinned_app hrms https://github.com/frappe/hrms.git version-16 "$HRMS_GIT_REF"
  fi
  if [ "$INSTALL_INDIA_COMPLIANCE" = true ]; then
    fetch_pinned_app india_compliance \
      https://github.com/resilient-tech/india-compliance.git version-16 "$INDIA_COMPLIANCE_GIT_REF"
  fi
  bench setup requirements
  bench build
  umask 077
  printf '%s\n' "$expected_state" > "$state_file"
fi

cd "$bench_dir"
exec "$@"
