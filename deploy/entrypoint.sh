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

checkout_pinned_app() {
  app_path=$1
  expected_url=$2
  pinned_ref=$3
  remote_name=upstream
  remote_url=$(git -C "$app_path" remote get-url upstream 2>/dev/null || true)
  if [ "$remote_url" != "$expected_url" ]; then
    remote_name=origin
    remote_url=$(git -C "$app_path" remote get-url origin 2>/dev/null || true)
  fi
  [ "$remote_url" = "$expected_url" ] || {
    echo "Expected official Git remote missing from $app_path" >&2
    exit 1
  }
  git -C "$app_path" fetch --depth 1 "$remote_name" "$pinned_ref"
  git -C "$app_path" checkout --detach "$pinned_ref"
}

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
  checkout_pinned_app "$bench_dir/apps/frappe" \
    https://github.com/frappe/frappe.git "$FRAPPE_GIT_REF"
  cd "$bench_dir"

  fetch_pinned_app() {
    app=$1 repo=$2 branch=$3 pin=$4
    bench get-app "$app" "$repo" --branch "$branch" --skip-assets
    checkout_pinned_app "apps/$app" "$repo" "$pin"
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
  if [ -f apps/logicx_app/frontend/package-lock.json ]; then
    (
      cd apps/logicx_app/frontend
      npm ci --no-audit --no-fund
      npm run build
    )
  fi
  bench build
  umask 077
  printf '%s\n' "$expected_state" > "$state_file"
fi

cd "$bench_dir"
assets_dir=$bench_dir/assets
site_assets=$bench_dir/sites/assets
if [ ! -d "$assets_dir" ]; then
  echo 'Bench asset output is missing; refusing to start the site' >&2
  exit 1
fi
if [ -L "$site_assets" ]; then
  [ "$(readlink -f "$site_assets")" = "$(readlink -f "$assets_dir")" ] || {
    echo 'Unexpected sites/assets link target; preserve it and inspect manually' >&2
    exit 1
  }
elif [ -e "$site_assets" ]; then
  echo 'Unexpected sites/assets path; preserve it and inspect manually' >&2
  exit 1
else
  ln -s "$assets_dir" "$site_assets"
fi
exec "$@"
