import frappe
from frappe import _
from frappe.model.document import Document


class LXLineMaster(Document):
    def validate(self):
        for field in ("factory", "floor", "area"):
            value = self.get(field)
            if value and (self.is_new() or self.has_value_changed(field)):
                self.set(field, value.strip())

        # Older clients create lines with the original three location fields.
        if self.is_new() and self.line_name is None and all(
            self.get(field) for field in ("factory", "floor", "area")
        ):
            self.line_name = self.factory

        for field in ("line_no", "line_name"):
            value = (self.get(field) or "").strip()
            if not value:
                frappe.throw(_("{0} is required.").format(self.meta.get_label(field)), frappe.MandatoryError)
            self.set(field, value)
