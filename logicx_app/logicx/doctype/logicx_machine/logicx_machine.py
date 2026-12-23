import frappe
from frappe import _

from logicx_app.logicx.doctype.production_master import ProductionMaster


class LogicXMachine(ProductionMaster):
    def before_validate(self):
        super().before_validate()
        self.machine_id = self.name

    def before_rename(self, old_name, new_name, merge=False):
        frappe.throw(_("Machine ID cannot be changed."))
