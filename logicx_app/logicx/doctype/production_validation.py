import frappe
from frappe import _

from logicx_app.logicx.doctype.production_master import ProductionMaster


class NumberedProductionDocument(ProductionMaster):
    id_field = None

    def before_validate(self):
        super().before_validate()
        self.set(self.id_field, self.name)

    def before_rename(self, old_name, new_name, merge=False):
        frappe.throw(_("Generated production IDs cannot be changed."))


# Largest whole number that browser clients can compare exactly.
MAX_ORDER_QTY = 2**53 - 1


def whole_qty(value, minimum, maximum=2147483647):
    """Validate before Frappe truncates Int fields for storage."""
    if isinstance(value, float) and value.is_integer():
        value = int(value)
    text = str(value).strip()
    digits = text.lstrip("0") or "0"
    if (
        not text.isascii()
        or not text.isdecimal()
        or len(digits) > len(str(maximum))
        or not minimum <= int(digits) <= maximum
    ):
        if minimum == 0:
            frappe.throw(
                _("Target Qty must be a non-negative whole count within the supported integer range.")
            )
        frappe.throw(_("Qty must be a positive whole count within the supported integer range."))
    return int(digits)


def positive_qty(value):
    return whole_qty(value, 1)


def order_detail(order, row_name):
    if not order or not row_name:
        frappe.throw(_("Select an Order and an item row."))
    row = frappe.db.get_value(
        "LogicX Order Detail",
        {"name": row_name, "parenttype": "LogicX Order", "parentfield": "items", "parent": order},
        ["size", "colour", "variant", "qty", "style_no"],
        as_dict=True,
    )
    if not row:
        frappe.throw(_("Select an item row belonging to the selected Order."))
    return row


def effective_style(detail_style, order_style):
    return (detail_style or "").strip() or (order_style or "").strip() or None


def order_number(order):
    return frappe.db.get_value("LogicX Order", order, "ocr") if order else None
