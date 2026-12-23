#!/bin/sh
set -eu
cd /home/frappe/frappe-bench

app=/home/frappe/frappe-bench/apps/logicx_app
if [ ! -f "$app/pyproject.toml" ] || [ ! -f "$app/logicx_app/hooks.py" ]; then
  echo 'Mounted LogicX checkout is missing or invalid' >&2
  exit 1
fi

./env/bin/python -m pip install --no-deps -e "$app"
if [ ! -f sites/apps.txt ]; then
  printf 'frappe\nerpnext\n' > sites/apps.txt
fi
if ! grep -qx logicx_app sites/apps.txt; then
  printf '\nlogicx_app\n' >> sites/apps.txt
fi
if [ ! -e assets/logicx_app ] && [ ! -L assets/logicx_app ]; then
  ln -s "$app/logicx_app/public" assets/logicx_app
elif [ ! -L assets/logicx_app ]; then
  echo 'Unexpected existing LogicX asset path; inspect it before continuing' >&2
  exit 1
fi

exec "$@"
