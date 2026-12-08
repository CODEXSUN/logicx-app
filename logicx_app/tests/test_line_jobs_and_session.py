from types import SimpleNamespace
from unittest import TestCase
from unittest.mock import patch

import frappe

from logicx_app import api, hooks
from logicx_app.logicx.doctype.logicx_production.logicx_production import LogicXProduction


class TestLineJobs(TestCase):
    def setUp(self):
        assignments = [
            SimpleNamespace(machine="A", production_process="Seam"),
            SimpleNamespace(machine="B", production_process="Attam"),
        ]
        self.plan = SimpleNamespace(order="Order", assignments=assignments)
        self.job = SimpleNamespace(idx=1, machine="A", production_process="Seam", job_mode="Job Started")
        self.production = SimpleNamespace(order="Order", line_planning="Plan", machine_logs=[self.job])

    def validate(self):
        with (
            patch.object(frappe, "get_doc", return_value=self.plan),
            patch.object(frappe, "throw", side_effect=frappe.ValidationError),
            patch("logicx_app.logicx.doctype.logicx_production.logicx_production._", side_effect=str),
        ):
            LogicXProduction.validate_line_planning(self.production)

    def test_pair_must_match_one_assignment(self):
        self.validate()
        self.job.machine = "B"
        with self.assertRaises(frappe.ValidationError):
            self.validate()

    def test_maintenance_can_omit_process(self):
        self.job.job_mode = "Maintenance"
        self.job.production_process = None
        self.validate()

    def test_order_must_still_match(self):
        self.production.order = "Another Order"
        with self.assertRaises(frappe.ValidationError):
            self.validate()


class TestSessionCsrf(TestCase):
    def test_token_is_initialized_after_successful_login(self):
        self.assertEqual(hooks.on_session_creation, "logicx_app.api.mark_new_logicx_session")
        self.assertEqual(hooks.after_request, "logicx_app.api.initialize_session_csrf")
        context = SimpleNamespace(flags=frappe._dict(), session=SimpleNamespace(sid="new"))
        with (
            patch.object(api, "frappe", context),
            patch.object(api, "get_csrf_token") as token,
            patch.object(api, "check_app_permission") as access,
        ):
            api.mark_new_logicx_session(SimpleNamespace(user="Guest"))
            access.assert_not_called()
            access.return_value = False
            api.mark_new_logicx_session(SimpleNamespace(user="other"))
            api.initialize_session_csrf(SimpleNamespace(status_code=200))
            token.assert_not_called()
            access.return_value = True
            api.mark_new_logicx_session(SimpleNamespace(user="operator"))
            api.initialize_session_csrf(SimpleNamespace(status_code=400))
            token.assert_not_called()
            api.initialize_session_csrf(SimpleNamespace(status_code=200))
            token.assert_called_once_with()
