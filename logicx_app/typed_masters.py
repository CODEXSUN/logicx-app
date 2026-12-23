"""LX General Master is authoritative. Legacy REST resources keep same-ID projections.

React reads LX General Master filtered by exact type, and active=1 for new choices.
Persist the document name in existing link fields. Historical labels can be
read by name and type without the active filter. Vue uses the legacy resources.
"""
from contextlib import contextmanager
from hashlib import sha256

import frappe
from frappe import _

FIELDS = {
    "Buyer": "buyer_name",
    "Colour": "colour_name",
    "Size": "size_name",
    "Production Process": "process_name",
    "Machine Type": "machine_type_name",
}
LINKS = {
    "LogicX Machine": {"machine_type": "Machine Type"},
    "LogicX Order Detail": {"size": "Size", "colour": "Colour"},
    "LogicX Production Plan Step": {"production_process": "Production Process"},
    "LogicX Line Planning Assignment": {"production_process": "Production Process"},
    "LogicX Bundle Inward": {"size": "Size", "colour": "Colour"},
    "LogicX Production Task Detail": {"size": "Size", "colour": "Colour"},
    "LogicX Production": {"colour": "Colour"},
    "LogicX Production Machine Log": {"production_process": "Production Process"},
}
VALIDATED_LINKS = {**LINKS, "LogicX Order": {"buyer": "Buyer"}}
DERIVED = {"LogicX Bundle Inward", "LogicX Production"}


def installed():
    return frappe.get_meta("LX General Master").has_field("typed_key")


def typed_key(head, label):
    return sha256((head + "\0" + label.strip().casefold()).encode()).hexdigest()


def set_mapping(doc):
    if not installed():
        return
    previous = doc.get_doc_before_save()
    if previous and previous.type in FIELDS and previous.type != doc.type:
        frappe.throw(_("The type of a production master cannot change."))
    canonical = doc.type in FIELDS
    doc.typed_key = typed_key(doc.type, doc.master_name) if canonical else None
    if canonical:
        owner = frappe.db.get_value("LX General Master", {"typed_key": doc.typed_key}, "name")
        if owner and owner != doc.name:
            frappe.throw(_("A {0} value with that name already exists.").format(doc.type))
    doc.legacy_doctype = "LogicX " + doc.type if canonical else None
    doc.legacy_name = doc.name if canonical else None


@contextmanager
def syncing():
    # Request-local, never taken from a submitted Document's flags.
    previous = frappe.flags.get("logicx_sync_master")
    frappe.flags.logicx_sync_master = True
    try:
        yield
    finally:
        frappe.flags.logicx_sync_master = previous


def sync_projection(doc, method=None):
    if doc.type not in FIELDS or frappe.flags.get("logicx_sync_master") or not installed():
        return
    if doc.legacy_name != doc.name:
        frappe.throw(_("The generated master ID changed during insertion. Retry the operation."))
    values = {FIELDS[doc.type]: doc.master_name}
    if doc.type == "Buyer":
        values["buyer_details"] = doc.description
    with syncing():
        if frappe.db.exists(doc.legacy_doctype, doc.name):
            old = doc.get_doc_before_save()
            if not old or old.legacy_name != doc.name or old.legacy_doctype != doc.legacy_doctype:
                frappe.throw(_("An unmapped legacy master already uses this ID."))
            target = frappe.get_doc(doc.legacy_doctype, doc.name, for_update=True)
            if any(target.get(k) != value for k, value in values.items()):
                target.update(values)
                target.save()
        else:
            insert_same_id(doc.legacy_doctype, doc.name, values)


def sync_canonical(doc, method=None):
    if frappe.flags.get("logicx_sync_master") or not installed():
        return
    head = doc.doctype.removeprefix("LogicX ")
    values = {"master_name": doc.get(FIELDS[head])}
    if head == "Buyer":
        values["description"] = doc.buyer_details
    with syncing():
        if frappe.db.exists("LX General Master", doc.name):
            target = frappe.get_doc("LX General Master", doc.name, for_update=True)
            if (target.type, target.legacy_doctype, target.legacy_name) != (head, doc.doctype, doc.name):
                frappe.throw(_("A different LX General Master already uses this ID."))
            if any(target.get(k) != value for k, value in values.items()):
                target.update(values)
                target.save()
        else:
            insert_same_id("LX General Master", doc.name, {"type": head, "active": 1, **values})


def insert_same_id(doctype, name, values):
    target = frappe.get_doc({"doctype": doctype, **values}).insert(set_name=name)
    # Frappe can retry hash collisions with a different name.
    if target.name != name:
        frappe.throw(_("A concurrent master creation occupied the requested ID. Retry the operation."))


def retain_identity(doc, method=None, *args, **kwargs):
    if installed() and (doc.doctype != "LX General Master" or doc.type in FIELDS):
        frappe.throw(_("Keep the production master ID and deactivate its LX General Master to retire it."))


def validate_links(doc, method=None):
    if not installed():
        return
    previous = doc.get_doc_before_save()
    old = {(r.doctype, r.name): r for r in [previous, *previous.get_all_children()]} if previous else {}
    refs = [
        (row, field, head, row.get(field))
        for row in [doc, *doc.get_all_children()]
        for field, head in VALIDATED_LINKS.get(row.doctype, {}).items()
        if row.get(field)
    ]
    if not refs:
        return
    records = frappe.get_all("LX General Master", filters={"name": ["in", list({r[3] for r in refs})]},
                             fields=["name", "type", "active"], limit_page_length=0)
    by_name = {r.name: r for r in records}
    for row, field, head, value in refs:
        master = by_name.get(value)
        if not master or master.type != head:
            frappe.throw(_("{0} requires a {1} value.").format(row.meta.get_label(field), head))
        prior = old.get((row.doctype, row.name))
        historical = prior is not None and prior.get(field) == value
        if not master.active and not historical and row.doctype not in DERIVED:
            frappe.throw(_("Select an active {0} value.").format(head))
