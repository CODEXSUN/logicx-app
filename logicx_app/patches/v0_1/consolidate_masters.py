"""Read-only plan: bench --site SITE execute logicx_app.patches.v0_1.consolidate_masters.dry_run.

Deploy with normal writes paused. The post-model-sync patch never merges equal
labels or rekeys a reference. Any unresolved collision aborts the transaction.
"""
from collections import Counter, defaultdict
from hashlib import sha256
import json

import frappe

from logicx_app.typed_masters import FIELDS, LINKS, set_mapping, sync_canonical, sync_projection, typed_key


def dry_run():
    available = set(frappe.db.get_table_columns("LX General Master"))
    fields = ["name", "type", "master_name", "description"]
    fields += sorted({"legacy_doctype", "legacy_name", "typed_key"} & available)
    general = {r.name: r for r in frappe.get_all("LX General Master", fields=fields, limit_page_length=0)}
    names = defaultdict(set)
    claims = defaultdict(set)
    collisions = []
    mapping = []
    legacy_ids = {}
    for head, field in FIELDS.items():
        dt = "LogicX " + head
        rows = frappe.get_all(dt, fields=["name", field] + (["buyer_details"] if head == "Buyer" else []),
                              limit_page_length=0, order_by="name asc")
        legacy_ids[head] = {r.name for r in rows}
        for row in rows:
            gm = general.get(row.name)
            mapping.append(dict(legacy_doctype=dt, legacy_name=row.name, general_master=row.name,
                                action="mapped" if gm else "create_general"))
            name = (row.get(field) or "").strip()
            names[(head, name.casefold())].add(row.name)
            claims[row.name].add(head)
            if not name or name != row.get(field):
                collisions.append(f"{dt} {row.name}: blank or untrimmed label")
            if gm and (gm.type != head or gm.legacy_doctype != dt or gm.legacy_name != row.name
                       or gm.master_name != name or (head == "Buyer" and gm.description != row.buyer_details)):
                collisions.append(f"{dt} {row.name}: occupied ID or inconsistent projection")

    for row in general.values():
        claims[row.name].add(row.type)
        if row.type not in FIELDS:
            continue
        name = (row.master_name or "").strip()
        names[(row.type, name.casefold())].add(row.name)
        if not name or name != row.master_name:
            collisions.append(f"LX General Master {row.name}: blank or untrimmed label")
        if row.name not in legacy_ids[row.type]:
            mapping.append(dict(legacy_doctype="LogicX " + row.type, legacy_name=row.name,
                                general_master=row.name, action="create_projection"))
        elif row.typed_key != typed_key(row.type, name):
            collisions.append(f"LX General Master {row.name}: invalid typed value key")

    for key, ids in names.items():
        if len(ids) > 1:
            collisions.append(f"Duplicate {key[0]} value {key[1]!r}: {sorted(ids)}")
    for name, heads in claims.items():
        if len(heads) > 1:
            collisions.append(f"ID {name} claimed by multiple types: {sorted(heads)}")

    relations = {}
    for dt, links in LINKS.items():
        for field, head in links.items():
            rows = frappe.get_all(dt, fields=["name", field], order_by="name asc", limit_page_length=0)
            pairs = [(r.name, r[field]) for r in rows if r[field]]
            missing = sorted({value for _, value in pairs} - legacy_ids[head])
            if missing:
                collisions.append(f"{dt}.{field}: missing {head} IDs {missing}")
            relations[dt + "." + field] = {
                "count": len(pairs), "digest": sha256(json.dumps(pairs).encode()).hexdigest()
            }
    fixtures = frappe.get_all(
        "LogicX Demo Fixture", filters={"reference_doctype": ["in", ["LogicX " + h for h in FIELDS]]},
        fields=["name", "reference_doctype", "reference_name"], order_by="name asc", limit_page_length=0,
    )
    for row in fixtures:
        if row.reference_name not in legacy_ids[row.reference_doctype.removeprefix("LogicX ")]:
            collisions.append(f"Fixture {row.name} references a missing {row.reference_doctype}")
    relations["LogicX Demo Fixture"] = {
        "count": len(fixtures), "digest": sha256(json.dumps(fixtures, sort_keys=True).encode()).hexdigest(),
    }
    return dict(mapping=mapping, collisions=collisions, relations=relations,
                actions=dict(Counter(r["action"] for r in mapping)))


def execute():
    before = dry_run()
    if before["collisions"]:
        frappe.throw("LX General Master migration requires review: " + "; ".join(before["collisions"]))
    for row in before["mapping"]:
        if row["action"] == "create_general":
            sync_canonical(frappe.get_doc(row["legacy_doctype"], row["legacy_name"]))
        elif row["action"] == "create_projection":
            doc = frappe.get_doc("LX General Master", row["general_master"], for_update=True)
            set_mapping(doc)
            frappe.db.set_value("LX General Master", doc.name, {
                key: doc.get(key) for key in ("typed_key", "legacy_doctype", "legacy_name")
            }, update_modified=False)
            sync_projection(doc)
    after = dry_run()
    expected = {(r["legacy_doctype"], r["legacy_name"], r["general_master"]) for r in before["mapping"]}
    actual = {(r["legacy_doctype"], r["legacy_name"], r["general_master"]) for r in after["mapping"]}
    if (after["collisions"] or before["relations"] != after["relations"] or expected != actual
            or any(r["action"] != "mapped" for r in after["mapping"])):
        frappe.throw("LX General Master mapping or production references failed reconciliation.")
