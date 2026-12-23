from frappe.model.document import Document


class ProductionMaster(Document):
    def before_validate(self):
        for field in self.meta.fields:
            if self.doctype == "LogicX Buyer" and field.fieldname == "buyer_details":
                continue
            if field.fieldtype in ("Data", "Small Text"):
                value = self.get(field.fieldname)
                if isinstance(value, str):
                    self.set(field.fieldname, value.strip())
