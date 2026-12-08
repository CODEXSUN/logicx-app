import frappe

from logicx_app.logicx.doctype.production_validation import NumberedProductionDocument, order_number, positive_qty


class LogicXProductionTask(NumberedProductionDocument):
    id_field = "task_id"

    def before_validate(self):
        super().before_validate()
        self.order_no = order_number(self.order)
        if self.is_new() and self.order and not self.style_no:
            self.style_no = frappe.db.get_value("LogicX Order", self.order, "style_no")
        for row in self.items:
            row.qty = positive_qty(row.qty)
        self.qty = sum(row.qty for row in self.items)
        if self.items:
            positive_qty(self.qty)
