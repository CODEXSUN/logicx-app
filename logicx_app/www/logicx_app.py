import frappe
from frappe import _
from frappe.translate import get_messages_for_boot
from frappe.utils import get_system_timezone

from logicx_app.api import check_app_permission

no_cache = 1


def get_context():
	if frappe.session.user == "Guest":
		frappe.local.flags.redirect_location = "/login?redirect-to=/logicx-app"
		raise frappe.Redirect

	if not check_app_permission():
		frappe.throw(_("You do not have permission to access LogicX"), frappe.PermissionError)

	boot = get_boot()
	return {"boot": boot, "csrf_token": boot.csrf_token}


def get_launcher_apps():
	apps = []
	for name in ("erpnext", "frappe"):
		if name not in frappe.get_installed_apps():
			continue
		for item in frappe.get_hooks("add_to_apps_screen", app_name=name):
			if item.get("name") != name:
				continue
			check = item.get("has_permission")
			if not check or frappe.get_attr(check)():
				apps.append(
					{
						"label": "ERPNext" if name == "erpnext" else "Frappe",
						"href": item["route"],
						"logo": item["logo"],
					}
				)
	return apps


def get_boot():
	system_timezone = get_system_timezone()
	return frappe._dict(
		{
			"site_name": frappe.local.site,
			"csrf_token": frappe.sessions.get_csrf_token(),
			"user": frappe.session.user,
			"display_name": frappe.get_cached_value("User", frappe.session.user, "full_name")
			or frappe.session.user,
			"launcher_apps": get_launcher_apps(),
			"translated_messages": get_messages_for_boot(),
			"timezone": {
				"system": system_timezone,
				"user": frappe.db.get_value("User", frappe.session.user, "time_zone")
				or system_timezone,
			},
		}
	)
