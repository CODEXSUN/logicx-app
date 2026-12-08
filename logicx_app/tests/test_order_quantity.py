"""Order declarations remain independent of the quantities on child rows."""
from types import SimpleNamespace
from unittest import TestCase
from unittest.mock import patch

import frappe

from logicx_app.logicx.doctype.logicx_order.logicx_order import LogicXOrder
from logicx_app.logicx.doctype import production_validation


class TestDeclaredOrderQuantity(TestCase):
    def validate(self, value, qty=12):
        order = SimpleNamespace(
            get={"order_qty": value}.get, items=[frappe._dict(qty=qty)], get_doc_before_save=lambda: None,
        )
        LogicXOrder.validate(order)
        return order.order_qty

    def test_missing_and_mismatched_declarations(self):
        self.assertIsNone(self.validate(None))
        self.assertIsNone(self.validate(" "))
        self.assertEqual(self.validate(" 0013 "), "13")
        self.assertEqual(self.validate(12), "12")

    def test_bad_declarations_and_invalid_detail_rows(self):
        with patch.object(production_validation, "_", side_effect=str), patch.object(
            frappe, "throw", side_effect=frappe.ValidationError
        ):
            for value in (0, False, -1, 1.5, "1e2", 2**53):
                with self.subTest(value=value), self.assertRaises(frappe.ValidationError):
                    self.validate(value)
            with self.assertRaises(frappe.ValidationError):
                self.validate(12, qty=0)
