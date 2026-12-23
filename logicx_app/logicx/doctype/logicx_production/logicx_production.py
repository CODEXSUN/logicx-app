import frappe
from frappe import _
from frappe.utils import get_datetime

from logicx_app.logicx.doctype.production_master import ProductionMaster
from logicx_app.logicx.doctype.production_validation import positive_qty


class LogicXProduction(ProductionMaster):
    def before_validate(self):
        super().before_validate()
        self.qty = positive_qty(self.qty)
        if self.bundle:
            bundle = frappe.get_doc("LogicX Bundle Inward", self.bundle, for_update=True)
            if bundle.order != self.order:
                frappe.throw(_("Select a bundle belonging to this Order."))
            if self.qty > bundle.qty:
                frappe.throw(_("Production quantity exceeds the selected bundle quantity."))
            self.colour = bundle.colour
            if not self.style_no:
                source = frappe.db.get_value(
                    "LogicX Order Detail",
                    {
                        "name": bundle.order_detail,
                        "parent": self.order,
                        "parenttype": "LogicX Order",
                        "parentfield": "items",
                    },
                    ["name", "style_no"], as_dict=True,
                )
                if source:
                    self.style_no = (source.style_no or "").strip() or frappe.db.get_value(
                        "LogicX Order", self.order, "style_no"
                    )
        for row in self.machine_logs:
            self.validate_machine_log(row)
        if self.line_planning:
            self.validate_line_planning()
        self.validate_output()

    def validate_line_planning(self):
        plan = frappe.get_doc("LogicX Line Planning", self.line_planning, for_update=True)
        if plan.order != self.order:
            frappe.throw(_("Line Planning must belong to the selected Order."))
        assigned = {(a.machine, a.production_process) for a in plan.assignments}
        for row in self.machine_logs:
            if row.job_mode == "Job Started" and (row.machine, row.production_process) not in assigned:
                message = _("Job row {0} must use a machine and process assigned together on the selected line plan.")
                frappe.throw(message.format(row.idx))

    def validate_output(self):
        previous = self.get_doc_before_save()
        accepted = self.output_status == "Final Accepted"
        if previous and previous.accepted_bundle and (
            not accepted or previous.bundle != self.bundle or previous.line_planning != self.line_planning
        ):
            frappe.throw(_("An accepted bundle cannot be reassigned or returned to process activity."))
        self.accepted_bundle = None
        self.accepted_at = None
        if not accepted:
            return
        if not self.line_planning or not self.bundle:
            frappe.throw(_("Final acceptance requires a bundle and line planning."))
        if self.qty != frappe.db.get_value("LogicX Bundle Inward", self.bundle, "qty"):
            frappe.throw(_("Final acceptance covers the entire selected bundle."))
        closed_jobs = [
            get_datetime(row.bundle_check_out_at) for row in self.machine_logs
            if row.job_mode == "Job Started" and row.bundle_check_out_at and row.user_check_out_at
        ]
        if not closed_jobs:
            frappe.throw(_("Final acceptance requires a completed job with user and bundle checkout."))
        self.accepted_bundle = self.bundle
        self.accepted_at = previous.accepted_at if previous and previous.accepted_bundle else max(closed_jobs)

    def validate_machine_log(self, row):
        if row.bundle and row.bundle != self.bundle:
            frappe.throw(_("Machine log row {0} references a different bundle.").format(row.idx))
        if row.job_mode == "Job Started":
            row.bundle = self.bundle
            if not (row.labour and row.production_process and row.bundle):
                frappe.throw(_("Job row {0} requires labour, production process and bundle.").format(row.idx))
        for check_in, check_out in (
            (row.user_check_in_at, row.user_check_out_at),
            (row.bundle_check_in_at, row.bundle_check_out_at),
        ):
            if check_out and (not check_in or get_datetime(check_out) < get_datetime(check_in)):
                frappe.throw(_("Row {0} checkout requires a check-in at or before checkout.").format(row.idx))
