"""Live dashboard read API. Frappe returns each value in its standard message envelope.

get_access() -> {"views": ["owner", "manager", "supervisor", "monitor"],
                 "lines": {"monitor": [{"name", "label"}], "supervisor": [...]}}
get_dashboard(view, line=None) -> {"view", "as_of", "last_update", "lines",
    "totals", "orders", "trend", "exceptions", "plans", "stations", "selected_line"}.
Role-inapplicable lists are empty. All counts are garment pieces. Timestamps carry offsets.
Daily trend entries carry date, output (garment pieces) and accepted_bundles.
trend_range spans the first through last observed acceptance dates, inclusive, in
Asia/Kolkata. Missing dates have no bucket. A monitor sees only its selected line.
output_period compares the latest recorded, elapsed IST day with its preceding calendar
day only when both have acceptances in the selected scope. Process step_id identifies a
single planned/manual duration sample even when multiple line plans reference it.
"""

from collections import defaultdict
from datetime import date, datetime, timedelta
from zoneinfo import ZoneInfo

import frappe
from frappe import _
from frappe.utils import get_datetime, get_system_timezone

VIEWS = {"Owner": "owner", "Manager": "manager", "Supervisor": "supervisor", "Line Monitor": "monitor"}
INDIA = ZoneInfo("Asia/Kolkata")


def iso(value):
    if not value:
        return None
    value = get_datetime(value)
    if value.tzinfo is None:
        value = value.replace(tzinfo=ZoneInfo(get_system_timezone()))
    return value.astimezone(INDIA).isoformat()


def output_period(daily, today):
    """Compare the latest recorded complete IST day only with its preceding calendar day."""
    eligible = {r["date"]: r for r in daily if r["date"] < today.isoformat()}
    if not eligible:
        return None
    latest = max(eligible)
    current = eligible[latest]
    period = {"current": current, "timezone": "Asia/Kolkata"}
    prior_day = (date.fromisoformat(latest) - timedelta(days=1)).isoformat()
    if prior_day in eligible:
        prior = eligible[prior_day]
        period.update(previous=prior, delta_output=current["output"] - prior["output"])
    return period


def rows(doctype, fields, filters=None):
    return frappe.get_all(doctype, fields=fields.split(), filters=filters or {}, limit_page_length=0)


def related(doctype, fields, key, names, **filters):
    return rows(doctype, fields, {**filters, key: ["in", list(names)]}) if names else []


def access():
    user = frappe.session.user
    if user == "Guest":
        frappe.throw(_("Sign in to view dashboards."), frappe.PermissionError)
    if user == "Administrator":
        return {view: None for view in VIEWS.values()}
    grants = {}
    for row in rows("LogicX Dashboard Access", "dashboard line", {"user": user}):
        view = VIEWS.get(row.dashboard)
        if view in ("owner", "manager"):
            grants[view] = None
        elif view and row.line:
            grants.setdefault(view, set()).add(row.line)
    return grants


def line_options(allowed):
    if allowed == set():
        return []
    records = rows(
        "LX Line Master", "name line_no line_name", {"name": ["in", list(allowed)]} if allowed else {}
    )
    return sorted(
        [
            {"name": r.name, "label": " / ".join(filter(None, (r.line_no, r.line_name)))}
            for r in records
        ],
        key=lambda r: r["label"],
    )


@frappe.whitelist(methods=["GET"])
def get_access():
    grants = access()
    return {
        "user": frappe.session.user,
        "views": list(grants),
        "lines": {v: line_options(grants[v]) for v in ("supervisor", "monitor") if v in grants},
    }


@frappe.whitelist(methods=["GET"])
def get_dashboard(view: str, line: str | None = None):
    grants = access()
    if view not in grants:
        frappe.throw(_("Dashboard access denied."), frappe.PermissionError)
    scoped = view in ("supervisor", "monitor")
    allowed = grants[view]
    if line and (not scoped or (allowed is not None and line not in allowed)):
        frappe.throw(_("Line access denied."), frappe.PermissionError)
    options = line_options(allowed if scoped else None)
    if line and line not in {entry["name"] for entry in options}:
        frappe.throw(_("Line access denied."), frappe.PermissionError)
    if view == "monitor" and not line:
        line = options[0]["name"] if options else None
    visible = {line} if line else {entry["name"] for entry in options}
    plans = related(
        "LogicX Line Planning",
        "name line order production_plan planning_date shift target_qty modified",
        "line",
        visible,
    )
    plan_map = {p.name: p for p in plans}
    fields = "name order bundle line_planning qty accepted_bundle accepted_at modified"
    production = (
        related("LogicX Production", fields, "line_planning", plan_map)
        if scoped
        else rows("LogicX Production", fields)
    )
    order_fields = "name ocr order_name status modified"
    orders = (
        related("LogicX Order", order_fields, "name", {p.order for p in plans})
        if scoped
        else rows("LogicX Order", order_fields)
    )
    order_map = {o.name: o for o in orders}
    output = defaultdict(int)
    plan_output = defaultdict(int)
    daily = {}
    exceptions = []
    for record in production:
        if record.accepted_bundle:
            output[record.order] += record.qty
            plan_output[record.line_planning] += record.qty
            if record.accepted_at:
                day = iso(record.accepted_at)[:10]
                bucket = daily.setdefault(day, {"date": day, "output": 0, "accepted_bundles": 0})
                bucket["output"] += record.qty
                bucket["accepted_bundles"] += 1
        elif not record.line_planning:
            exceptions.append({"kind": "unassigned_activity", "reference": record.name})
    changes = [p.modified for p in plans] + [r.modified for r in production]
    response = {
        "view": view,
        "as_of": datetime.now(INDIA).isoformat(),
        "last_update": None,
        "selected_line": line,
        "lines": options,
        "orders": [],
        "totals": {},
        "trend": [],
        "exceptions": exceptions,
        "plans": [],
        "stations": [],
    }
    if not scoped:
        maintenance = related(
            "LogicX Production Machine Log",
            "parent user_check_in_at user_check_out_at",
            "parent",
            {r.name for r in production},
            parenttype="LogicX Production",
            job_mode="Maintenance",
        )
        for m in maintenance:
            if m.user_check_in_at and not m.user_check_out_at:
                exceptions.append({"kind": "maintenance_check_in_open", "reference": m.parent})
        changes.extend(o.modified for o in orders)
        details = related(
            "LogicX Order Detail",
            "parent qty",
            "parent",
            order_map,
            parenttype="LogicX Order",
            parentfield="items",
        )
        bundles = rows("LogicX Bundle Inward", "order qty modified")
        changes.extend(b.modified for b in bundles)
        ordered, inward = defaultdict(int), defaultdict(int)
        for row in details:
            ordered[row.parent] += row.qty
        for b in bundles:
            inward[b.order] += b.qty
        for o in sorted(orders, key=lambda item: item.ocr):
            metrics = {
                "ordered": ordered[o.name],
                "inward": inward[o.name],
                "output": output[o.name],
                "wip": inward[o.name] - output[o.name],
                "remaining": max(0, ordered[o.name] - output[o.name]),
            }
            response["orders"].append(
                {"name": o.name, "ocr": o.ocr, "order_name": o.order_name, "status": o.status, **metrics}
            )
            if inward[o.name] > ordered[o.name]:
                exceptions.append({"kind": "inward_exceeds_order", "reference": o.ocr})
            if o.status == "Completed" and metrics["remaining"]:
                exceptions.append({"kind": "completed_order_has_balance", "reference": o.ocr})
        response["totals"] = {
            k: sum(o[k] for o in response["orders"])
            for k in ("ordered", "inward", "output", "wip", "remaining")
        }
    trend = [daily[day] for day in sorted(daily)]
    response["trend"] = trend
    response["trend_range"] = {
        "start_date": trend[0]["date"] if trend else None,
        "end_date": trend[-1]["date"] if trend else None,
        "timezone": "Asia/Kolkata",
        "bucket": "day",
        "unit": "pieces",
    }
    response["output_period"] = output_period(trend, date.fromisoformat(response["as_of"][:10]))
    if view != "owner":
        line_details(response, view, plans, plan_map, plan_output, order_map, production, changes)
    response["last_update"] = iso(max(changes)) if changes else None
    return response


def line_details(response, view, plans, plan_map, plan_output, orders, production, changes):
    process_plans = {p.production_plan for p in plans}
    steps = related(
        "LogicX Production Plan Step",
        "name parent production_process planned_duration actual_duration idx",
        "parent",
        process_plans,
        parenttype="LogicX Production Plan",
        parentfield="process_steps",
    )
    assignments = related(
        "LogicX Line Planning Assignment",
        "parent production_process machine",
        "parent",
        plan_map,
        parenttype="LogicX Line Planning",
        parentfield="assignments",
    )
    parents = {r.name: r for r in production if r.line_planning in plan_map}
    logs = related(
        "LogicX Production Machine Log",
        "parent machine production_process job_mode user_check_in_at user_check_out_at bundle_check_in_at bundle_check_out_at",
        "parent",
        parents,
        parenttype="LogicX Production",
        parentfield="machine_logs",
    )
    process_ids = {r.production_process for r in [*steps, *assignments, *logs] if r.production_process}
    process_names = {
        r.name: r.process_name
        for r in related("LogicX Production Process", "name process_name", "name", process_ids)
    }
    machine_ids = {r.machine for r in [*assignments, *logs]}
    machines = {
        r.name: r.equipment_label or r.name
        for r in related("LogicX Machine", "name equipment_label", "name", machine_ids)
    }
    durations = defaultdict(list)
    for s in sorted(steps, key=lambda s: s.idx):
        durations[s.parent].append(
            {
                "step_id": s.name,
                "process": process_names.get(s.production_process),
                "planned_seconds": s.planned_duration,
                "actual_seconds": s.actual_duration,
            }
        )
    for p in sorted(plans, key=lambda p: (str(p.planning_date), str(p.modified)), reverse=True):
        response["plans"].append(
            {
                "name": p.name,
                "line": p.line,
                "ocr": orders[p.order].ocr,
                "date": str(p.planning_date),
                "shift": p.shift,
                "target": p.target_qty or None,
                "output": plan_output[p.name],
                "steps": durations[p.production_plan] if view == "manager" else [],
            }
        )
        if view == "manager":
            for s in durations[p.production_plan]:
                if s["actual_seconds"] and s["actual_seconds"] > s["planned_seconds"]:
                    response["exceptions"].append(
                        {"kind": "actual_exceeds_plan", "reference": p.name, "process": s["process"]}
                    )
    if view == "manager":
        return
    stations = {}

    def station(plan, machine, process):
        key = (plan, machine, process)
        if key not in stations:
            stations[key] = {
                "planning": plan,
                "line": plan_map[plan].line,
                "ocr": orders[plan_map[plan].order].ocr,
                "machine": machines.get(machine, machine),
                "machine_id": machine,
                "process": process_names.get(process),
                "state": "No open check-in",
                "open_check_ins": [],
                "last_event": None,
                "bundle": None,
            }
        return stations[key]

    for a in assignments:
        station(a.parent, a.machine, a.production_process)
    assigned_pairs = set(stations)
    for log in logs:
        parent = parents[log.parent]
        pair = (parent.line_planning, log.machine, log.production_process)
        if log.job_mode == "Job Started" and pair not in assigned_pairs:
            continue
        user_open = bool(log.user_check_in_at and not log.user_check_out_at)
        bundle_open = bool(log.bundle_check_in_at and not log.bundle_check_out_at)
        s = station(parent.line_planning, log.machine, log.production_process)
        last_event = max(
            (
                iso(t)
                for t in (
                    log.user_check_in_at,
                    log.user_check_out_at,
                    log.bundle_check_in_at,
                    log.bundle_check_out_at,
                )
                if t
            ),
            default=None,
        )
        if last_event and (not s["last_event"] or last_event > s["last_event"]):
            s["last_event"] = last_event
            s["bundle"] = parent.bundle if log.job_mode == "Job Started" else None
        if user_open or bundle_open:
            s["open_check_ins"].append(
                {
                    "mode": log.job_mode,
                    "bundle": parent.bundle if log.job_mode == "Job Started" else None,
                    "user_since": iso(log.user_check_in_at) if user_open else None,
                    "bundle_since": iso(log.bundle_check_in_at) if bundle_open else None,
                }
            )
            s["state"] = (
                "Maintenance"
                if any(x["mode"] == "Maintenance" for x in s["open_check_ins"])
                else "Job Started"
            )
    response["stations"] = list(stations.values())
    if view == "monitor" and response["plans"]:
        open_plans = {s["planning"] for s in response["stations"] if s["open_check_ins"]}
        current = next((p for p in response["plans"] if p["name"] in open_plans), response["plans"][0])
        response["plans"] = [current]
        response["stations"] = [s for s in response["stations"] if s["planning"] == current["name"]]
