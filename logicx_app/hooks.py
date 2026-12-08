app_name = "logicx_app"
app_title = "LogicX"
app_publisher = "CODEXSUN"
app_description = "LogicX application foundation for Frappe and ERPNext"
app_email = ""
app_license = "mit"
app_icon = "shopping-cart"
app_color = "#172554"
app_logo_url = "/assets/logicx_app/images/logicx-logo.svg?v=3"
app_home = "/logicx-app"

required_apps = ["erpnext"]

after_install = "logicx_app.install.after_install"
on_session_creation = "logicx_app.api.mark_new_logicx_session"
after_request = "logicx_app.api.initialize_session_csrf"

add_to_apps_screen = [
	{
		"name": app_name,
		"logo": app_logo_url,
		"title": app_title,
		"route": app_home,
	}
]

website_route_rules = [
	{"from_route": "/logicx-app", "to_route": "logicx_app"},
	{"from_route": "/logicx-app/<path:app_path>", "to_route": "logicx_app"},
]

# The legacy REST and Desk resources project the same typed General Master IDs.
doc_events = {
    "General Master": {
        "on_update": "logicx_app.typed_masters.sync_projection",
        "on_trash": "logicx_app.typed_masters.retain_identity",
        "before_rename": "logicx_app.typed_masters.retain_identity",
    },
}
for _head in ("Buyer", "Colour", "Size", "Production Process", "Machine Type"):
    doc_events["LogicX " + _head] = {
        "on_update": "logicx_app.typed_masters.sync_canonical",
        "on_trash": "logicx_app.typed_masters.retain_identity",
        "before_rename": "logicx_app.typed_masters.retain_identity",
    }
for _doctype in (
    "LogicX Machine", "LogicX Order", "LogicX Production Plan", "LogicX Line Planning",
    "LogicX Bundle Inward", "LogicX Production Task", "LogicX Production",
    "LogicX Order Detail", "LogicX Production Plan Step", "LogicX Line Planning Assignment",
    "LogicX Production Task Detail", "LogicX Production Machine Log",
):
    doc_events[_doctype] = {"validate": "logicx_app.typed_masters.validate_links"}
