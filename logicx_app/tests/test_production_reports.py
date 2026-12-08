"""Exercise the production report SQL with isolated provenance edge cases."""

import sqlite3
from datetime import date
from unittest import TestCase

from logicx_app.reports import ORDER_FACTS, ORDER_GROUPS, VARIANT_GROUPS
from logicx_app.dashboard import output_period


class TestAcceptedOutputPeriod(TestCase):
    def test_only_adjacent_completed_calendar_days_in_scope_can_produce_a_delta(self):
        first = {"date": "2026-11-25", "output": 30, "accepted_bundles": 1}
        second = {"date": "2026-11-26", "output": 45, "accepted_bundles": 2}
        today = {"date": "2026-11-28", "output": 5, "accepted_bundles": 1}
        as_of = date(2026, 11, 28)
        period = output_period([first, second, today], as_of)
        self.assertEqual(period["current"], second)
        self.assertEqual(period["previous"], first)
        self.assertEqual(period["delta_output"], 15)
        self.assertNotIn("delta_output", output_period([first, today], as_of))
        self.assertIsNone(output_period([today], as_of))


class TestReportProvenance(TestCase):
    def setUp(self):
        self.db = sqlite3.connect(":memory:")
        self.addCleanup(self.db.close)
        self.db.row_factory = sqlite3.Row
        self.db.create_function("GREATEST", 2, max)
        self.db.executescript("""
            CREATE TABLE `tabLogicX Order` (name, ocr, order_name, status, style_no);
            CREATE TABLE `tabLogicX Order Detail` (name, parent, parenttype, parentfield, qty, style_no, size, colour, variant);
            CREATE TABLE `tabLogicX Bundle Inward` (name, `order`, order_detail, qty);
            CREATE TABLE `tabLogicX Production` (`order`, bundle, accepted_bundle UNIQUE, qty);
            CREATE TABLE `tabLogicX Size` (name, size_name);
            CREATE TABLE `tabLogicX Colour` (name, colour_name);
            INSERT INTO `tabLogicX Size` VALUES ('M','Medium');
            INSERT INTO `tabLogicX Colour` VALUES ('C','Natural');
            INSERT INTO `tabLogicX Order` (name,ocr,order_name,status) VALUES ('A','OA','A','Draft'),('B','OB','B','Draft'),('C','OC','C','Draft');
            INSERT INTO `tabLogicX Order Detail` VALUES
                ('1','A','LogicX Order','items',40,'S1','M','C',' '),
                ('2','A','LogicX Order','items',60,'S1','M','C',NULL),
                ('3','B','LogicX Order','items',30,'S1','M','C','Unlabelled variant');
            INSERT INTO `tabLogicX Bundle Inward` VALUES
                ('B1','A','1',10),('B2','A','1',12),('B3','A','deleted',5),('B4','A','3',6);
            INSERT INTO `tabLogicX Production` VALUES
                ('A','B1','B1',10),('A','B1',NULL,10),('A','B3','B3',5);
        """)

    def test_group_by_source_row_without_multiplying_order_or_bundle_quantities(self):
        sql = ORDER_FACTS.format(order_filter="") + VARIANT_GROUPS.format(dimension_filter="")
        rows = self.db.execute(sql + "SELECT * FROM grouped").fetchall()
        keyed = {(r["order_id"], r["variant_state"]): dict(r) for r in rows}
        self.assertEqual(set(keyed), {("A", "unlabelled"), ("A", "unmapped"), ("B", "labelled")})
        blank = keyed["A", "unlabelled"]
        self.assertEqual((blank["ordered"], blank["inward"], blank["output"]), (100, 22, 10))
        self.assertEqual(blank["variant_label"], "Unlabelled variant")
        self.assertEqual((blank["size_label"], blank["colour_label"]), ("Medium", "Natural"))
        unmapped = keyed["A", "unmapped"]
        self.assertEqual((unmapped["ordered"], unmapped["inward"], unmapped["output"]), (0, 11, 5))
        self.assertEqual(keyed["B", "labelled"]["inward"], 0)

    def test_header_style_only_fills_mapped_rows_without_a_detail_style(self):
        self.db.execute("UPDATE `tabLogicX Order` SET style_no='Header' WHERE name='A'")
        self.db.execute("UPDATE `tabLogicX Order Detail` SET style_no='' WHERE name='1'")
        sql = ORDER_FACTS.format(order_filter="WHERE o.name='A'") + VARIANT_GROUPS.format(dimension_filter="")
        groups = {r["style_no"]: r for r in self.db.execute(sql + "SELECT * FROM grouped")}
        self.assertEqual(groups["Header"]["ordered"], 40)
        self.assertEqual(groups["S1"]["ordered"], 60)
        self.assertEqual(groups[None]["variant_state"], "unmapped")

    def test_dimension_totals_exclude_unattributable_quantities(self):
        sql = ORDER_FACTS.format(order_filter="WHERE o.name = 'A'") + VARIANT_GROUPS.format(
            dimension_filter="WHERE style_no = 'S1'"
        )
        self.assertEqual(
            tuple(
                self.db.execute(sql + "SELECT SUM(ordered), SUM(inward), SUM(output) FROM grouped").fetchone()
            ),
            (100, 22, 10),
        )

    def test_order_progress_retains_empty_orders_and_unmapped_output(self):
        sql = ORDER_FACTS.format(order_filter="") + ORDER_GROUPS
        rows = {r["order_id"]: dict(r) for r in self.db.execute(sql + "SELECT * FROM grouped")}
        self.assertEqual((rows["A"]["inward"], rows["A"]["output"], rows["A"]["remaining"]), (33, 15, 85))
        self.assertEqual(rows["C"]["ordered"], 0)
