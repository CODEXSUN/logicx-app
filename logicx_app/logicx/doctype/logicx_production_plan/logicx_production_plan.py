import math

import frappe
from frappe import _

from logicx_app.logicx.doctype.production_validation import NumberedProductionDocument


class LogicXProductionPlan(NumberedProductionDocument):
    id_field = "plan_id"

    def validate(self):
        if self.production_manager:
            user = frappe.get_doc("User", self.production_manager)
            user.check_permission("read")
            if not user.enabled or user.name == "Guest":
                frappe.throw(_("Select an enabled production manager."))
        for step in self.process_steps:
            step.description = (step.description or "").strip()
            for fieldname in ("planned_duration", "actual_duration"):
                value = step.get(fieldname)
                if value not in (None, ""):
                    try:
                        seconds = float(value)
                    except (TypeError, ValueError):
                        frappe.throw(_("Duration must be a number of seconds."))
                    if not math.isfinite(seconds) or seconds < 0:
                        frappe.throw(_("Duration must be a finite, nonnegative number of seconds."))
        previous = self.get_doc_before_save()
        if previous:
            self.validate_assigned_processes(previous)

    def validate_assigned_processes(self, previous):
        removed = {s.production_process for s in previous.process_steps} - {
            s.production_process for s in self.process_steps
        }
        if not removed:
            return
        line = frappe.qb.DocType("LogicX Line Planning")
        assignment = frappe.qb.DocType("LogicX Line Planning Assignment")
        used = (
            frappe.qb.from_(line)
            .join(assignment)
            .on(assignment.parent == line.name)
            .select(assignment.name)
            .where(
                (line.production_plan == self.name)
                & (assignment.parenttype == "LogicX Line Planning")
                & (assignment.parentfield == "assignments")
                & assignment.production_process.isin(sorted(removed))
            )
            .limit(1)
        ).run()
        if used:
            frappe.throw(_("A process assigned on a line plan must remain on its production plan."))
