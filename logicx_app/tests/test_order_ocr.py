"""Coverage for Order creation modes and replay protection through Frappe saves."""
from uuid import uuid4

import frappe
from frappe.tests import IntegrationTestCase


class TestOrderOCR(IntegrationTestCase):
    def create(self, **values):
        return frappe.get_doc({"doctype": "LogicX Order", "order_name": "OCR test", **values}).insert()

    def test_auto_is_stable_and_replayed_request_cannot_insert_again(self):
        token = str(uuid4())
        order = self.create(ocr_mode="Auto", ocr_request_id=token)
        self.assertRegex(order.ocr, r"^OCR-\d{5,}$")
        identity = (order.name, order.ocr)
        order.order_name = "Edited order"
        order.save()
        self.assertEqual((order.name, order.ocr), identity)
        with self.assertRaises(frappe.ValidationError):
            self.create(ocr_mode="Auto", ocr_request_id=token)
        order.ocr = "Replacement"
        with self.assertRaises(frappe.ValidationError):
            order.save()

    def test_manual_legacy_and_reserved_namespace(self):
        code = "TEST-" + uuid4().hex
        legacy = self.create(ocr=code)
        self.assertEqual((legacy.ocr, legacy.ocr_mode), (code, "Manual"))
        for invalid in ("", code, "OCR-00055"):
            with self.subTest(ocr=invalid), self.assertRaises(frappe.ValidationError):
                self.create(ocr_mode="Manual", ocr=invalid)
