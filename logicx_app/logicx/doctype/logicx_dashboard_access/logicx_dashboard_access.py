import frappe

from frappe.model.document import Document


class LogicXDashboardAccess(Document):
    def validate(self):
        if self.user == "Guest":
            frappe.throw("Guest cannot be granted dashboard access.")
        if self.dashboard in ("Supervisor", "Line Monitor") and not self.line:
            frappe.throw("A scoped dashboard requires a line.")
        if self.dashboard in ("Owner", "Manager") and self.line:
            frappe.throw("Portfolio dashboard access applies across lines.")
