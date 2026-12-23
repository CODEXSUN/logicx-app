import frappe
from frappe.tests import IntegrationTestCase


class IntegrationTestLineMaster(IntegrationTestCase):
    def test_normal_fields_and_identity(self):
        line = frappe.get_doc({
            "doctype": "LX Line Master", "line_no": " QA-01 ", "line_name": " Sewing ",
        }).insert()
        self.assertRegex(line.name, r"^LM-\d{5,}$")
        self.assertEqual((line.line_no, line.line_name), ("QA-01", "Sewing"))
        line.line_name = " "
        with self.assertRaises(frappe.MandatoryError):
            line.save()

    def test_legacy_create_and_partial_update(self):
        line = frappe.get_doc({
            "doctype": "LX Line Master", "line_no": "QA-02", "factory": " Mill ",
            "floor": "1", "area": "A",
        }).insert()
        self.assertEqual(line.line_name, "Mill")
        line.factory = "Another factory"
        line.save()
        self.assertEqual(line.reload().line_name, "Mill")

    def test_missing_name_on_normal_create(self):
        line = frappe.get_doc({"doctype": "LX Line Master", "line_no": "QA-03"})
        with self.assertRaises(frappe.MandatoryError):
            line.insert()
