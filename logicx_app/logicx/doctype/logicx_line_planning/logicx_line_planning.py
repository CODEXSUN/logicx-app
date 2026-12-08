import frappe
from frappe import _

from logicx_app.logicx.doctype.production_master import ProductionMaster
from logicx_app.logicx.doctype.production_validation import order_number, whole_qty


class LogicXLinePlanning(ProductionMaster):
    def before_validate(self):
        super().before_validate()
        if self.target_qty not in (None, ""):
            self.target_qty = whole_qty(self.target_qty, 0)
        if not self.production_plan:
            return
        plan = frappe.get_doc("LogicX Production Plan", self.production_plan)
        self.order = plan.order
        self.order_no = order_number(self.order)
        previous = self.get_doc_before_save()
        if previous and (previous.order, previous.line) != (self.order, self.line):
            if frappe.db.exists("LogicX Production", {"line_planning": self.name}):
                frappe.throw(_("A line planning record used by Production must retain its order and line."))
        processes = {step.production_process for step in plan.process_steps}
        for row in self.assignments:
            if row.production_process not in processes:
                frappe.throw(_("Assignment row {0} must use a process from the selected plan.").format(row.idx))
        if previous:
            self.validate_removed_assignments(previous)

    def validate_removed_assignments(self, previous):
        current = {(a.machine, a.production_process) for a in self.assignments}
        removed = {(a.machine, a.production_process) for a in previous.assignments} - current
        if not removed:
            return
        production = frappe.qb.DocType("LogicX Production")
        log = frappe.qb.DocType("LogicX Production Machine Log")
        used = (
            frappe.qb.from_(production)
            .join(log).on(log.parent == production.name)
            .select(log.machine, log.production_process)
            .distinct()
            .where(
                (production.line_planning == self.name)
                & (log.parenttype == "LogicX Production")
                & (log.parentfield == "machine_logs")
                & (log.job_mode == "Job Started")
            )
        ).run()
        if removed.intersection(used):
            frappe.throw(_("A machine/process assignment used by a production job must remain on this line plan."))
