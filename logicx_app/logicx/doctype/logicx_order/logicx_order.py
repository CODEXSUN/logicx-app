import frappe
from frappe import _
from frappe.query_builder.functions import Max

from logicx_app.order_numbering import assign_ocr
from logicx_app.logicx.doctype.production_master import ProductionMaster
from logicx_app.logicx.doctype.production_validation import MAX_ORDER_QTY, effective_style, positive_qty, whole_qty


class LogicXOrder(ProductionMaster):
    def before_validate(self):
        submitted_ocr = self.ocr
        super().before_validate()
        if not self.is_new():
            self.ocr = submitted_ocr
        assign_ocr(self)

    def validate(self):
        # Optional Frappe Int columns store zero when blank. Keep omissions null.
        declared = self.get("order_qty")
        self.order_qty = (
            None if declared is None or (isinstance(declared, str) and not declared.strip())
            else str(whole_qty(declared, 1, MAX_ORDER_QTY))
        )
        for row in self.items:
            row.qty = positive_qty(row.qty)
        previous = self.get_doc_before_save()
        if previous:
            self.validate_bundle_sources(previous)

    def validate_bundle_sources(self, previous):
        def dimensions(row, order):
            return (row.size, row.colour, row.variant or "", row.style_no or "",
                    effective_style(row.style_no, order.style_no))

        current = {row.name: row for row in self.items}
        changed = set()
        for old in previous.items:
            row = current.get(old.name)
            if (
                not row
                or row.qty < old.qty
                or dimensions(row, self) != dimensions(old, previous)
            ):
                changed.add(old.name)
        if not changed:
            return

        bundle = frappe.qb.DocType("LogicX Bundle Inward")
        used = (
            frappe.qb.from_(bundle)
            .select(bundle.order_detail, Max(bundle.qty))
            .where((bundle.order == self.name) & bundle.order_detail.isin(sorted(changed)))
            .groupby(bundle.order_detail)
        ).run()
        old_rows = {row.name: row for row in previous.items}
        for name, largest_bundle in used:
            row = current.get(name)
            if not row or dimensions(row, self) != dimensions(old_rows[name], previous):
                frappe.throw(
                    _(
                        "An order detail used by a bundle must retain its row, size, colour, variant and style."
                    )
                )
            if row.qty < largest_bundle:
                frappe.throw(_("Order detail quantity cannot be below its largest existing bundle."))
