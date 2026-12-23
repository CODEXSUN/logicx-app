import frappe
from frappe import _

from logicx_app.logicx.doctype.production_validation import NumberedProductionDocument, order_detail, positive_qty


class LogicXBundleInward(NumberedProductionDocument):
    id_field = "bundle_id"

    def before_validate(self):
        super().before_validate()
        row = order_detail(self.order, self.order_detail)
        self.size = row.size
        self.colour = row.colour
        self.variant = row.variant
        self.qty = positive_qty(row.qty if self.qty in (None, "") else self.qty)
        if self.qty > row.qty:
            frappe.throw(_("Bundle quantity exceeds the selected order detail quantity."))
        previous = self.get_doc_before_save()
        if previous and (previous.order, previous.order_detail, previous.qty) != (self.order, self.order_detail, self.qty):
            if frappe.db.exists("LogicX Production", {"bundle": self.name}):
                frappe.throw(_("A bundle used by Production must retain its order, source row and quantity."))
