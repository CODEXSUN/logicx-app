"""Local synthetic fixtures. Run with bench --site logicx.localhost execute logicx_app.demo.seed.

Each document and website login has a dedicated fixture ledger entry. Optional initial
passwords come from LOGICX_DEMO_{OWNER,MANAGER,SUPERVISOR,MONITOR}_PASSWORD in the
Bench process. Existing fixtures, passwords, records and counters are never replaced.
"""

import os
from datetime import datetime, timedelta
from zoneinfo import ZoneInfo

import frappe
from frappe.utils import get_system_timezone

PREFIX = "LX-TIR-DEMO-V1"
QUANTITIES = (50000, 55000, 60000, 65000, 70000, 75000, 45000, 80000)
STYLES = (
    "Pique Polo",
    "Henley Tee",
    "Rib Tank",
    "Raglan Tee",
    "Jersey Dress",
    "Crew Tee",
    "Knit Shorts",
    "Jogger",
)
ROLES = {"owner": "Owner", "manager": "Manager", "supervisor": "Supervisor", "monitor": "Line Monitor"}


def fixture(key, doctype, values, identity=None):
    key = f"{PREFIX}-{key}"
    link = frappe.db.get_value(
        "LogicX Demo Fixture", key, ["reference_doctype", "reference_name", "owner"], as_dict=True
    )
    if link:
        if (
            link.owner != "Administrator"
            or link.reference_doctype != doctype
            or not frappe.db.exists(doctype, link.reference_name)
        ):
            frappe.throw(f"Fixture ownership mismatch: {key}")
        doc = frappe.get_doc(doctype, link.reference_name)
        if doc.owner != "Administrator" or any(doc.get(k) != v for k, v in (identity or {}).items()):
            frappe.throw(f"Fixture identity changed: {key}. Review before rerunning.")
        return doc
    if identity and frappe.db.exists(doctype, identity):
        frappe.throw(f"Existing unmanaged {doctype} conflicts with fixture {key}.")
    if frappe.flags.get("logicx_demo_existing"):
        frappe.throw(f"Existing demo ledger is incomplete at {key}. Review before rerunning.")
    doc = frappe.get_doc({"doctype": doctype, **values}).insert()
    frappe.get_doc(
        {
            "doctype": "LogicX Demo Fixture",
            "fixture_key": key,
            "reference_doctype": doctype,
            "reference_name": doc.name,
        }
    ).insert()
    return doc


def seed():
    if (
        frappe.local.site != "logicx.localhost"
        or frappe.conf.db_type != "postgres"
        or frappe.conf.db_host != "cx-postgres"
        or frappe.session.user != "Administrator"
    ):
        frappe.throw("The Tirupur fixtures require the local cx-frappe PostgreSQL site and Administrator.")
    try:
        frappe.flags.logicx_demo_existing = bool(
            frappe.db.exists("LogicX Demo Fixture", {"fixture_key": ["like", PREFIX + "-%"]})
        )
        result = build_demo()
        frappe.db.commit()
        return result
    except Exception:
        frappe.db.rollback()
        raise
    finally:
        frappe.flags.pop("logicx_demo_existing", None)


def master(key, doctype, field, value):
    return fixture(key, "LogicX " + doctype, {field: value}, {field: value}).name


def build_demo():
    users = {}
    for key, role in ROLES.items():
        email = f"tirupur.{key}@example.com"
        values = {
            "email": email,
            "first_name": "Demo " + role,
            "enabled": 1,
            "user_type": "Website User",
            "send_welcome_email": 0,
            "time_zone": "Asia/Kolkata",
        }
        password = os.environ.get(f"LOGICX_DEMO_{key.upper()}_PASSWORD")
        if password:
            values["new_password"] = password
        user = fixture("USER-" + key, "User", values, {"email": email})
        if (
            user.user_type != "Website User"
            or not user.enabled
            or any(r.role not in ("All", "Guest") for r in user.roles)
        ):
            frappe.throw("Demo dashboard accounts must be enabled website users without privileged roles.")
        users[key] = user.name
    buyer = fixture(
        "BUYER",
        "LogicX Buyer",
        {"buyer_name": "Tirupur Demo Knit Collective", "buyer_details": "Synthetic garment buyer."},
        {"buyer_name": "Tirupur Demo Knit Collective"},
    )
    sizes = [master("SIZE-" + s, "Size", "size_name", "Demo " + s) for s in ("S", "M", "L", "XL")]
    colours = [
        master("COLOUR-" + str(i), "Colour", "colour_name", "Demo " + v)
        for i, v in enumerate(("Indigo", "Saffron", "Jade", "Coral"))
    ]
    processes = [
        master("PROCESS-" + str(i), "Production Process", "process_name", v)
        for i, v in enumerate(("01 Side Seam", "02 Attam"))
    ]
    machine_type = master("OVERLOCK", "Machine Type", "machine_type_name", "Demo Overlock")
    lines, equipment, labour = [], [], []
    for i in range(4):
        identity = {
            "factory": "Tirupur Demo Unit",
            "floor": str(1 + i // 2),
            "area": "Knitting Hall " + str(i + 1),
            "line_no": f"D{i + 1:02}",
        }
        values = {**identity, "line_name": identity["factory"]}
        lines.append(fixture("LINE-" + str(i), "Line Master", values, identity).name)
        pair = []
        for j in range(2):
            n = 125 + i * 2 + j
            serial = f"SIM-TIR-2022-{n}"
            pair.append(
                fixture(
                    "MACHINE-" + str(n),
                    "LogicX Machine",
                    {
                        "machine_type": machine_type,
                        "brand": "Siruba",
                        "sub_type": "Four-thread overlock",
                        "equipment_label": f"Machine {n}",
                        "mfg_date": "2022-05-18",
                        "serial_no": serial,
                        "description": "Fictional overlock station for the Tirupur manual-entry demonstration.",
                        "service_history": [
                            {
                                "service_date": "2026-11-10",
                                "details": "Simulated knife alignment and oil change.",
                                "serviced_by": "Demo Workshop Team",
                            }
                        ],
                    },
                    {"serial_no": serial},
                ).name
            )
        equipment.append(pair)
        code = f"SIM-TIR-L{i + 1:02}"
        labour.append(
            fixture(
                "LABOUR-" + str(i),
                "LogicX Labour",
                {
                    "labour_name": f"Demo Operator {i + 1}",
                    "skill": "Overlock",
                    "active": 1,
                    "labour_id": code,
                    "allocated_area": identity["area"],
                },
                {"labour_id": code},
            ).name
        )
    for key, role in ROLES.items():
        scopes = lines[:2] if key == "supervisor" else lines[:1] if key == "monitor" else [None]
        for i, line in enumerate(scopes):
            values = {"user": users[key], "dashboard": role}
            if line:
                values["line"] = line
            fixture(f"ACCESS-{key}-{i}", "LogicX Dashboard Access", values, values)

    for i, qty in enumerate(QUANTITIES):
        seed_order(i, qty, sizes, colours, users, processes, lines, equipment, labour, buyer.name)
    return {
        "fixture_set": PREFIX,
        "orders": 8,
        "ordered": sum(QUANTITIES),
        "accounts": users,
        "lines": lines,
        "equipment_125": equipment[0][0],
        "source": "Synthetic manual entries",
    }


def seed_order(i, qty, sizes, colours, users, processes, lines, equipment, labour, buyer_id):
    key = f"O{i + 1:02}"
    ocr = f"{PREFIX}-{key}"
    status = "Completed" if i < 2 else "In Production" if i < 6 else "Draft"
    items = [
        {
            "size": sizes[j],
            "colour": colours[(i + j) % 4],
            "variant": ("Solid", "Stripe")[j % 2],
            "style_no": f"SIM-{101 + i}",
            "qty": qty * percent // 100,
        }
        for j, percent in enumerate((20, 25, 30, 25))
    ]
    order = fixture(
        key,
        "LogicX Order",
        {"ocr": ocr, "order_name": STYLES[i], "buyer": buyer_id, "style_no": items[0]["style_no"],
         "order_qty": qty, "status": status, "items": items},
        {"ocr": ocr},
    )
    if len(order.items) != 4 or sum(r.qty for r in order.items) != qty:
        frappe.throw(f"Fixture order {ocr} no longer has its four expected rows and ordered total.")
    if i >= 6:
        return
    line = (i - 2) % 4
    # Closed orders occupy earlier simulated shifts. Each active order occupies a distinct line.
    local_start = datetime(2026, 11, 23 + i, 14 if i % 2 else 6, tzinfo=ZoneInfo("Asia/Kolkata"))
    start = local_start.astimezone(ZoneInfo(get_system_timezone())).replace(tzinfo=None)
    steps = [
        {"production_process": p, "description": desc, "planned_duration": 600, "actual_duration": duration}
        for p, desc, duration in zip(processes, ("Join side seams", "Attam finishing pass"), (720, 780))
    ]
    plan = fixture(
        key + "-PLAN",
        "LogicX Production Plan",
        {"order": order.name, "production_manager": users["manager"], "process_steps": steps},
    )
    planning = fixture(
        key + "-LINE",
        "LogicX Line Planning",
        {
            "production_plan": plan.name,
            "planning_date": local_start.date(),
            "line": lines[line],
            "shift": "Evening" if i % 2 else "Morning",
            "target_qty": qty if i < 2 else qty // 4,
            "assignments": [
                {"production_process": p, "machine": m} for p, m in zip(processes, equipment[line])
            ],
        },
    )
    fixture(
        key + "-TASK",
        "LogicX Production Task",
        {
            "order": order.name,
            "style_no": items[0]["style_no"],
            "description": "Synthetic manual shift allocation.",
            "items": [{k: v for k, v in row.items() if k != "style_no"} for row in items],
        },
    )
    for j, row in enumerate(order.items if i < 2 else order.items[:2]):
        units = row.qty if i < 2 else row.qty // 2
        bundle = fixture(
            f"{key}-B{j}",
            "LogicX Bundle Inward",
            {"order": order.name, "order_detail": row.name, "qty": units},
        )
        accepted = i < 2 or j == 0
        stamp = start + timedelta(minutes=30 * j)
        logs = []
        for k, p in enumerate(processes if accepted else processes[:1]):
            at = stamp + timedelta(minutes=12 * k)
            job = {
                "machine": equipment[line][k],
                "labour": labour[line],
                "production_process": p,
                "job_mode": "Job Started",
                "user": users["supervisor"],
                "user_check_in_at": at,
                "bundle_check_in_at": at,
            }
            if accepted:
                job.update(
                    user_check_out_at=at + timedelta(minutes=12 + k),
                    bundle_check_out_at=at + timedelta(minutes=12 + k),
                )
            logs.append(job)
        if i == 2 and not accepted:
            logs.append(
                {
                    "machine": equipment[line][1],
                    "job_mode": "Maintenance",
                    "user": users["supervisor"],
                    "user_check_in_at": stamp,
                }
            )
        fixture(
            f"{key}-P{j}",
            "LogicX Production",
            {
                "order": order.name,
                "bundle": bundle.name,
                "qty": units,
                "line_planning": planning.name,
                "output_status": "Final Accepted" if accepted else "Process Activity",
                "machine_logs": logs,
            },
        )
