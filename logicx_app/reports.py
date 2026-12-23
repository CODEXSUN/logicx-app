"""Authenticated production reporting, via GET /api/method/logicx_app.reports.<method>.

get_overview(view?, line?) returns view, metrics, reports and as_of. Views are
owner, manager or supervisor. An account without overview grants gets empty metrics.
get_report(report, view?, order?, line?, style_no?, size?, colour?, variant?,
           variant_state?, status?, shift?, page=1, page_size=50)
returns report, view, rows, totals, total_rows, page, page_size, as_of.
Use variant, order_progress or line_output. Order matches exact document ID or OCR,
size/colour match exact ID or display name, line is a LX Line Master ID. Other text
filters are exact. variant_state=unlabelled or unmapped selects distinct buckets.
Unsupported filter combinations are rejected. Totals cover all matching pages.
Alternatively send a JSON filters object (ocr is accepted as an alias for order).
"""

from datetime import datetime

import frappe
from frappe import _

from logicx_app.dashboard import INDIA, access, get_dashboard

REPORTS = {
    "owner": ("variant", "order_progress", "line_output"),
    "manager": ("variant", "order_progress", "line_output"),
    "supervisor": ("line_output",),
}


def deny():
    frappe.throw(_("Production reporting access denied."), frappe.PermissionError)


def select_view(grants, view, report=None):
    if view:
        if view not in grants or view not in REPORTS or (report and report not in REPORTS[view]):
            deny()
        return view
    return next((v for v in REPORTS if v in grants and (not report or report in REPORTS[v])), None)


@frappe.whitelist(methods=["GET"])
def get_overview(view: str | None = None, line: str | None = None):
    view = select_view(access(), view)
    if not view:
        return {"view": None, "metrics": {}, "reports": [], "as_of": datetime.now(INDIA).isoformat()}
    snapshot = get_dashboard(view, line)
    if view == "supervisor":
        plans = snapshot["plans"]
        metrics = {
            "lines": len({p["line"] for p in plans}),
            "plans": len(plans),
            "output": sum(p["output"] for p in plans),
            "target": sum(p["target"] for p in plans)
            if plans and all(p["target"] is not None for p in plans)
            else None,
        }
    else:
        metrics = {**snapshot["totals"], "orders": len(snapshot["orders"])}
    return {"view": view, "metrics": metrics, "reports": list(REPORTS[view]), "as_of": snapshot["as_of"]}


# Each accepted_bundle is unique in the Production table. Activity and maintenance
# have a NULL key. Keep the accepted measure independent of the number of job logs.
ORDER_FACTS = """
    WITH orders AS (
        SELECT o.name AS order_id, o.ocr, o.order_name, o.status, o.style_no AS order_style FROM `tabLogicX Order` o
        {order_filter}
    ), details AS (
        SELECT d.* FROM `tabLogicX Order Detail` d JOIN orders o ON o.order_id = d.parent
        WHERE d.parenttype = 'LogicX Order' AND d.parentfield = 'items'
    ), facts AS (
        SELECT d.parent AS order_id, d.name AS detail_id, d.qty AS ordered, 0 AS inward, 0 AS output
        FROM details d
        UNION ALL
        SELECT b.`order`, b.order_detail, 0, b.qty, 0
        FROM `tabLogicX Bundle Inward` b JOIN orders o ON o.order_id = b.`order`
        UNION ALL
        SELECT p.`order`, b.order_detail, 0, 0, p.qty
        FROM `tabLogicX Production` p JOIN orders o ON o.order_id = p.`order`
        LEFT JOIN `tabLogicX Bundle Inward` b ON b.name = p.accepted_bundle
            AND b.name = p.bundle AND b.`order` = p.`order`
        WHERE NULLIF(p.accepted_bundle, '') IS NOT NULL
    )
"""

ORDER_GROUPS = """
    , grouped AS (
        SELECT o.order_id, o.ocr, o.order_name, o.status,
            COALESCE(SUM(f.ordered),0) AS ordered, COALESCE(SUM(f.inward),0) AS inward,
            COALESCE(SUM(f.output),0) AS output,
            COALESCE(SUM(f.inward - f.output),0) AS wip,
            GREATEST(0, COALESCE(SUM(f.ordered - f.output),0)) AS remaining
        FROM orders o LEFT JOIN facts f ON f.order_id = o.order_id
        GROUP BY o.order_id, o.ocr, o.order_name, o.status
    )
"""

VARIANT_GROUPS = """
    , dimensions AS (
        SELECT f.*, o.ocr, CASE WHEN d.name IS NOT NULL THEN
            COALESCE(NULLIF(TRIM(d.style_no),''), NULLIF(TRIM(o.order_style),'')) END AS style_no, d.size, d.colour,
            s.size_name AS size_label, c.colour_name AS colour_label, NULLIF(TRIM(d.variant),'') AS variant,
            CASE WHEN d.name IS NULL THEN 'unmapped' WHEN NULLIF(TRIM(d.variant),'') IS NULL
                 THEN 'unlabelled' ELSE 'labelled' END AS variant_state
        FROM facts f JOIN orders o ON o.order_id = f.order_id
        LEFT JOIN details d ON d.name = f.detail_id AND d.parent = f.order_id
        LEFT JOIN `tabLogicX Size` s ON s.name = d.size
        LEFT JOIN `tabLogicX Colour` c ON c.name = d.colour
    ), grouped AS (
        SELECT order_id, ocr, style_no, size, size_label, colour, colour_label, variant, variant_state,
            CASE WHEN variant_state = 'unmapped' THEN 'Unmapped order detail'
                 WHEN variant_state = 'unlabelled' THEN 'Unlabelled variant' ELSE variant END AS variant_label,
            SUM(ordered) AS ordered, SUM(inward) AS inward, SUM(output) AS output, SUM(inward-output) AS wip
        FROM dimensions {dimension_filter}
        GROUP BY order_id, ocr, style_no, size, size_label, colour, colour_label, variant, variant_state
    )
"""

LINE_GROUPS = """
    WITH planned AS (
        SELECT lp.name, lp.line, lp.`order` AS order_id, lp.target_qty, lp.planning_date, lp.shift, o.ocr,
               l.line_no, l.line_name, l.floor, l.area, l.factory
        FROM `tabLogicX Line Planning` lp JOIN `tabLogicX Order` o ON o.name = lp.`order`
        JOIN `tabLX Line Master` l ON l.name = lp.line
        {planning_filter}
    ), per_plan AS (
        SELECT p.line_planning, SUM(p.qty) AS output
        FROM `tabLogicX Production` p JOIN planned lp ON lp.name = p.line_planning AND lp.order_id = p.`order`
        WHERE NULLIF(p.accepted_bundle,'') IS NOT NULL GROUP BY p.line_planning
    ), grouped AS (
        SELECT lp.line, lp.line_no, lp.line_name, lp.floor, lp.area, lp.factory, lp.order_id, lp.ocr, lp.planning_date, lp.shift,
               COUNT(*) AS plans,
               CASE WHEN COUNT(NULLIF(lp.target_qty,0)) = COUNT(*) THEN SUM(lp.target_qty) END AS target,
               SUM(COALESCE(p.output,0)) AS output
        FROM planned lp LEFT JOIN per_plan p ON p.line_planning = lp.name
        GROUP BY lp.line, lp.line_no, lp.line_name, lp.floor, lp.area, lp.factory, lp.order_id, lp.ocr, lp.planning_date, lp.shift
    )
"""


def where(clauses):
    return "WHERE " + " AND ".join(clauses) if clauses else ""


@frappe.whitelist(methods=["GET"])
def get_report(
    report: str,
    view: str | None = None,
    order: str | None = None,
    line: str | None = None,
    style_no: str | None = None,
    size: str | None = None,
    colour: str | None = None,
    variant: str | None = None,
    variant_state: str | None = None,
    status: str | None = None,
    shift: str | None = None,
    filters: str | dict | None = None,
    page: int = 1,
    page_size: int = 50,
):
    grants = access()
    if report not in REPORTS["owner"]:
        frappe.throw(_("Unknown production report."))
    view = select_view(grants, view, report)
    if not view:
        deny()
    if page < 1 or not 1 <= page_size <= 100:
        frappe.throw(_("Page must be positive and page size must be between 1 and 100."))
    params = {
        "order": order,
        "line": line,
        "style_no": style_no,
        "size": size,
        "colour": colour,
        "variant": variant,
        "variant_state": variant_state,
        "status": status,
        "shift": shift,
    }
    if filters:
        values = frappe.parse_json(filters)
        if not isinstance(values, dict):
            frappe.throw(_("Expected a report filters object."))
        for key, value in values.items():
            key = "order" if key == "ocr" else key
            if key not in params or not isinstance(value, str) or (params[key] and params[key] != value):
                frappe.throw(_("Unknown or conflicting report filter."))
            params[key] = value
    if (params["line"] or params["shift"]) and report != "line_output":
        frappe.throw(_("Line and shift filters require Line Output."))
    if params["status"] and report != "order_progress":
        frappe.throw(_("Status requires Order Progress."))
    if report != "variant" and any(params[k] for k in ("style_no","size","colour","variant","variant_state")):
        frappe.throw(_("Dimension filters require the Variant Report."))
    if params["variant_state"] not in (None, "", "unmapped", "unlabelled", "labelled") or (
        params["variant"] and params["variant_state"] in ("unmapped", "unlabelled")
    ):
        frappe.throw(_("Invalid variant filter combination."))
    params.update(limit=page_size, offset=(page - 1) * page_size)
    clauses = ["(o.name = %(order)s OR o.ocr = %(order)s)"] if params["order"] else []
    if params["status"]:
        clauses.append("o.status = %(status)s")
    if report == "line_output":
        allowed = grants[view]
        if allowed is not None:
            if params["line"] and params["line"] not in allowed:
                deny()
            clauses.append("lp.line IN %(allowed)s" if allowed else "1=0")
            params["allowed"] = tuple(sorted(allowed))
        if params["line"]:
            clauses.append("lp.line = %(line)s")
        if params["shift"]:
            clauses.append("lp.shift = %(shift)s")
        query = LINE_GROUPS.format(planning_filter=where(clauses))
        measures = ("plans", "output")
        sort = "line_no, line_name, line, ocr, order_id, planning_date, shift"
    else:
        query = ORDER_FACTS.format(order_filter=where(clauses))
        measures = ("ordered", "inward", "output", "wip")
        if report == "order_progress":
            query += ORDER_GROUPS
            measures += ("remaining",)
            sort = "ocr, order_id"
        else:
            conditions = []
            for key in ("style_no", "variant", "variant_state"):
                if params[key]:
                    conditions.append(f"{key} = %({key})s")
            for key in ("size", "colour"):
                if params[key]:
                    conditions.append(f"({key} = %({key})s OR {key}_label = %({key})s)")
            query += VARIANT_GROUPS.format(dimension_filter=where(conditions))
            sort = "ocr, order_id, style_no, size_label, size, colour_label, colour, variant_state, variant"

    summary = ", ".join(f"COALESCE(SUM({key}),0) AS {key}" for key in measures)
    totals = frappe.db.sql(
        query + " SELECT COUNT(*) AS total_rows, " + summary + " FROM grouped", params, as_dict=True
    )[0]
    total_rows = totals.pop("total_rows")
    result = frappe.db.sql(
        query + f" SELECT * FROM grouped ORDER BY {sort} LIMIT %(limit)s OFFSET %(offset)s",
        params,
        as_dict=True,
    )
    if report == "line_output":
        for row in result:
            row["line_label"] = " / ".join(filter(None, (row.line_no, row.line_name)))
    return {
        "report": report,
        "view": view,
        "rows": result,
        "totals": totals,
        "total_rows": total_rows,
        "page": page,
        "page_size": page_size,
        "as_of": datetime.now(INDIA).isoformat(),
    }
