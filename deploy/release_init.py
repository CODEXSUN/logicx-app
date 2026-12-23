"""Initialize one fresh site using a database-scoped account."""
from __future__ import annotations

import json
import os
import re
from pathlib import Path
from urllib.parse import quote

BENCH = Path("/home/frappe/logicx-data/frappe-bench")


def configuration(values: dict) -> dict:
	required = (
		"site",
		"database",
		"mariadb_database",
		"db_user",
		"db_password",
		"admin_password",
		"redis_username",
		"redis_password",
		"http_port",
		"socketio_port",
	)
	if any(not isinstance(values.get(key), str) or not values[key] for key in required):
		raise ValueError("Incomplete private site configuration")
	identifier = re.compile(r"[A-Za-z0-9_]{1,64}")
	for key in ("database", "mariadb_database", "db_user"):
		if not identifier.fullmatch(values[key]):
			raise ValueError(f"Invalid database identifier in {key}")
	if values["database"] != values["mariadb_database"]:
		raise ValueError("FRAPPE_DB_NAME must match MARIADB_DATABASE")
	username = quote(values["redis_username"], safe="")
	password = quote(values["redis_password"], safe="")
	return {
		"db_host": "mariadb",
		"db_port": 3306,
		"redis_cache": f"redis://{username}:{password}@redis:6379/0",
		"redis_queue": f"redis://{username}:{password}@redis:6379/1",
		"redis_socketio": f"redis://{username}:{password}@redis:6379/1",
		"socketio_port": int(values["socketio_port"]),
		"webserver_port": 8000,
		"host_name": f"http://{values['site']}:{values['http_port']}",
		"serve_default_site": True,
		"default_site": values["site"],
		"developer_mode": 0,
	}


def main() -> None:
	values = json.loads(Path("/tmp/logicx-install.json").read_text())
	config = configuration(values)
	site = values["site"]
	if "/" in site or site in {".", ".."}:
		raise ValueError("Invalid site name")
	optional_apps = []
	for key, app in (
		("install_crm", "crm"),
		("install_hrms", "hrms"),
		("install_india_compliance", "india_compliance"),
	):
		if not isinstance(values.get(key), bool):
			raise ValueError(f"Invalid optional app setting {key}")
		if values[key]:
			optional_apps.append(app)
	os.chdir(BENCH / "sites")
	if Path(site).exists():
		raise RuntimeError("Site already exists; preserve it and review the retained installation state")
	os.umask(0o077)
	Path("common_site_config.json").write_text(json.dumps(config, indent=2))
	Path("common_site_config.json").chmod(0o600)
	installed_apps = ["frappe", "erpnext", "logicx_app", *optional_apps]
	Path("apps.txt").write_text("\n".join(installed_apps) + "\n")
	Path("currentsite.txt").write_text(site + "\n")
	import frappe
	from frappe.installer import _new_site

	frappe.init(site, new_site=True)
	_new_site(
		db_name=values["database"],
		site=site,
		db_type="mariadb",
		db_user=values["db_user"],
		db_password=values["db_password"],
		admin_password=values["admin_password"],
		db_host="mariadb",
		db_port=3306,
		setup_db=False,
		install_apps=["erpnext", "logicx_app", *optional_apps],
	)
	Path(site, "site_config.json").chmod(0o600)
	frappe.init(site=site)
	frappe.connect()
	frappe.db.set_single_value("System Settings", "enable_scheduler", 1)
	frappe.db.commit()
	apps = frappe.get_installed_apps()
	if not set(installed_apps).issubset(apps):
		raise RuntimeError("Required installed applications are missing")
	frappe.destroy()
	asset_root = BENCH / "assets"
	for app in installed_apps[1:]:
		if not (asset_root / app).is_dir():
			raise RuntimeError(f"Bench asset output is missing for {app}")
	if not (asset_root / "logicx_app/frontend/index.html").is_file():
		raise RuntimeError("LogicX frontend build output is missing")
	print("LogicX fresh site installation verified", flush=True)


if __name__ == "__main__":
	main()
