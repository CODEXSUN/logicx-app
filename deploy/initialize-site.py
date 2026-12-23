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


def optional_app(name: str) -> bool:
	value = os.environ.get(name, "false").lower()
	if value not in {"true", "false"}:
		raise RuntimeError(f"{name} must be true or false")
	return value == "true"


values = {
	"site": required("FRAPPE_SITE_NAME"),
	"database": required("FRAPPE_DB_NAME"),
	"mariadb_database": required("MARIADB_DATABASE"),
	"db_user": required("MARIADB_USER"),
	"db_password": required("MARIADB_PASSWORD"),
	"admin_password": required("FRAPPE_ADMIN_PASSWORD"),
	"redis_username": required("REDIS_USERNAME"),
	"redis_password": required("REDIS_PASSWORD"),
	"http_port": required("FRAPPE_HTTP_PORT"),
	"socketio_port": required("FRAPPE_SOCKETIO_PORT"),
	"install_crm": optional_app("INSTALL_CRM"),
	"install_hrms": optional_app("INSTALL_HRMS"),
	"install_india_compliance": optional_app("INSTALL_INDIA_COMPLIANCE"),
}
secret_file = Path("/tmp/logicx-install.json")
secret_file.write_text(json.dumps(values), encoding="utf8")
secret_file.chmod(0o600)
runpy.run_path("/opt/logicx/release_init.py", run_name="__main__")
