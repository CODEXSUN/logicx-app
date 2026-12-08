"""Exercise the same Frappe resource handlers used by React and frozen Vue."""
from unittest.mock import patch
from uuid import uuid4

import frappe
from frappe.api import v1
from frappe.tests import IntegrationTestCase

from logicx_app.typed_masters import FIELDS


class TestTypedMasterResources(IntegrationTestCase):
    def save_resource(self, doctype, data, name=None):
        with patch.object(v1, "get_request_form_data", return_value=data.copy()):
            return v1.update_doc(doctype, name) if name else v1.create_doc(doctype)

    def test_same_id_round_trip_for_every_legacy_resource(self):
        label = "Integration " + uuid4().hex
        for head, field in FIELDS.items():
            legacy = "LogicX " + head
            payload = {field: label}
            if head == "Buyer":
                payload["buyer_details"] = "  " + "multiline\n" * 180 + "  "
            row = self.save_resource(legacy, payload)
            master = v1.read_doc("General Master", row.name)
            self.assertEqual((master.type, master.master_name), (head, label))
            if head == "Buyer":
                self.assertEqual(master.description, payload["buyer_details"])
            self.save_resource("General Master", {"active": 0, "master_name": label + " A"}, row.name)
            self.assertEqual(v1.read_doc(legacy, row.name).get(field), label + " A")
            self.save_resource(legacy, {field: label + " B"}, row.name)
            master = v1.read_doc("General Master", row.name)
            self.assertEqual((master.master_name, master.active), (label + " B", 0))
            created = self.save_resource("General Master", {"type": head, "master_name": label})
            self.assertEqual(v1.read_doc(legacy, created.name).get(field), label)
            with self.assertRaises(frappe.ValidationError):
                self.save_resource("General Master", {"type": "Other"}, created.name)
            with self.assertRaises(frappe.ValidationError):
                self.save_resource("General Master", {"type": head, "master_name": label.upper()})
