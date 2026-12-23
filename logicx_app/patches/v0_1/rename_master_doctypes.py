"""Rename master DocTypes while retaining their tables, names, and link values."""

import frappe


RENAMES = (("General Master", "LX General Master"), ("Line Master", "LX Line Master"))


def execute():
	for old_name, new_name in RENAMES:
		old_exists = frappe.db.exists("DocType", old_name)
		new_exists = frappe.db.exists("DocType", new_name)
		if old_exists and new_exists:
			frappe.throw(
				f"Both {old_name} and {new_name} exist. Resolve duplicate master data before migration."
			)
		if old_exists:
			frappe.rename_doc("DocType", old_name, new_name, force=True)
