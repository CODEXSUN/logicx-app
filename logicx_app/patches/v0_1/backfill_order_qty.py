"""One-time initialization. Only declared quantities on existing blank orders are inferred."""
import frappe

from logicx_app.logicx.doctype.production_validation import MAX_ORDER_QTY


def order_totals():
    return frappe.db.sql(
        """
        SELECT o.name, o.ocr, o.order_qty, COUNT(d.name) AS row_count,
               COUNT(d.qty) AS qty_count, MIN(d.qty) AS min_qty, SUM(d.qty) AS detail_total
        FROM `tabLogicX Order` o
        LEFT JOIN `tabLogicX Order Detail` d
          ON d.parent = o.name AND d.parenttype = 'LogicX Order' AND d.parentfield = 'items'
        GROUP BY o.name, o.ocr, o.order_qty
        ORDER BY o.name
        """,
        as_dict=True,
    )


def eligible(row):
    return (row.row_count > 0 and row.qty_count == row.row_count
            and row.min_qty > 0 and row.detail_total <= MAX_ORDER_QTY)


def audit():
    """Bench-only read. Return exceptions and the number of eligible blank declarations."""
    result = {"eligible": 0, "matched": 0, "unknown": [], "mismatches": []}
    for row in order_totals():
        declared = (row.order_qty or "").strip()
        if not declared:
            if eligible(row):
                result["eligible"] += 1
            else:
                result["unknown"].append(row.ocr)
        elif declared == str(row.detail_total or 0):
            result["matched"] += 1
        else:
            result["mismatches"].append({
                "ocr": row.ocr, "order_qty": declared, "detail_total": int(row.detail_total or 0),
            })
    return result


def execute():
    for row in order_totals():
        if not (row.order_qty or "").strip() and eligible(row):
            frappe.db.sql(
                """
                UPDATE `tabLogicX Order` SET order_qty = %s
                WHERE name = %s AND NULLIF(TRIM(order_qty), '') IS NULL
                """,
                (str(row.detail_total), row.name),
            )
