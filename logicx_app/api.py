import frappe
from frappe.sessions import get_csrf_token

from logicx_app.logicx.doctype.production_validation import effective_style


def mark_new_logicx_session(login_manager):
	if login_manager.user != "Guest" and check_app_permission():
		frappe.flags.logicx_new_session = frappe.session.sid


def initialize_session_csrf(response, request=None):
	# Session creation precedes validation of the login POST. Wait until that
	# request succeeds, while the new session cookie is still on the server.
	new_session = frappe.flags.get("logicx_new_session")
	if new_session and response.status_code < 400 and new_session == frappe.session.sid:
		get_csrf_token()


def check_app_permission():
	if frappe.session.user == "Administrator":
		return True

	return frappe.has_permission("LogicX Product", ptype="read") or (
		frappe.session.user != "Guest" and frappe.db.exists("DocType", "LogicX Dashboard Access")
		and bool(frappe.db.exists("LogicX Dashboard Access", {"user": frappe.session.user}))
	)


@frappe.whitelist(methods=["GET"])
def get_order_details(order: str) -> list[dict]:
	doc = frappe.get_doc("LogicX Order", order)
	doc.check_permission("read")
	return [
		{**{field: row.get(field) for field in ("name", "qty", "size", "colour", "variant")},
		 "style_no": effective_style(row.style_no, doc.get("style_no"))}
		for row in doc.items
	]
