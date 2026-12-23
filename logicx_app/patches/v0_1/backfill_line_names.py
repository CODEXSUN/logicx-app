import frappe


def execute():
    # The legacy factory field was displayed as Line Name in Desk.
    for row in frappe.get_all(
        "LX Line Master", fields=["name", "line_name", "factory", "line_no"], limit_page_length=0
    ):
        if not (row.line_name or "").strip():
            value = (row.factory or "").strip() or (row.line_no or "").strip() or row.name
            frappe.db.set_value("LX Line Master", row.name, "line_name", value, update_modified=False)
