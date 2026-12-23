"""Create the first LogicX site from the private Compose environment."""
from __future__ import annotations

import json
import os
import runpy
from pathlib import Path


def required(name: str) -> str:
	value = os.environ.get(name, "")
	if not value:
		raise RuntimeError(f"Required setting {name} is empty")
	return value


values = {
	"site": required("FRAPPE_SITE_NAME"),
	"database": required("FRAPPE_DB_NAME"),
	"db_user": required("MARIADB_USER"),
	"db_password": required("MARIADB_PASSWORD"),
	"admin_password": required("FRAPPE_ADMIN_PASSWORD"),
	"redis_username": required("REDIS_USERNAME"),
	"redis_password": required("REDIS_PASSWORD"),
	"http_port": required("FRAPPE_HTTP_PORT"),
	"socketio_port": required("FRAPPE_SOCKETIO_PORT"),
}
secret_file = Path("/run/secrets/logicx-install.json")
secret_file.parent.mkdir(parents=True, exist_ok=True)
secret_file.write_text(json.dumps(values), encoding="utf8")
secret_file.chmod(0o600)
runpy.run_path("/opt/logicx/release_init.py", run_name="__main__")
