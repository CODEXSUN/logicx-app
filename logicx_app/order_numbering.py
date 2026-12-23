"""Allocate business OCRs independently of the Order's permanent hash document name."""
import re
from uuid import UUID

import frappe
from frappe import _
from frappe.database.sequence import create_sequence, get_next_val

SEQUENCE = "logicx_order_ocr"
SLUG = "_seq"


def install_sequence():
    create_sequence(SEQUENCE, slug=SLUG, check_not_exists=True)


def assign_ocr(doc):
    previous = doc.get_doc_before_save()
    if previous:
        if doc.ocr != previous.ocr or doc.get("ocr_mode") != previous.get("ocr_mode"):
            frappe.throw(_("A saved Order's OCR and entry mode cannot be changed."))
        if doc.get("ocr_request_id") != previous.get("ocr_request_id"):
            frappe.throw(_("The creation request ID cannot be changed."))
        return

    if doc.get("ocr_request_id"):
        try:
            doc.ocr_request_id = str(UUID(str(doc.ocr_request_id)))
        except ValueError:
            frappe.throw(_("Order creation request ID must be a UUID."))
        if frappe.db.exists("LogicX Order", {"ocr_request_id": doc.ocr_request_id}):
            frappe.throw(_("This Order Creation Request ID has already been saved."))

    doc.ocr_mode = doc.get("ocr_mode") or ("Manual" if doc.ocr else "Auto")
    if doc.ocr_mode == "Manual":
        if not doc.ocr:
            frappe.throw(_("Enter an OCR in Manual mode."), frappe.MandatoryError)
        if re.fullmatch(r"OCR-[0-9]{5,}", doc.ocr, re.IGNORECASE):
            frappe.throw(_("OCR followed by a dash and five or more digits is reserved for Auto mode."))
        if frappe.db.exists("LogicX Order", {"ocr": doc.ocr}):
            frappe.throw(_("An Order already uses this OCR."))
    elif doc.ocr_mode == "Auto":
        if doc.ocr:
            frappe.throw(_("Leave OCR blank in Auto mode or select Manual to enter an OCR."))
        while True:
            candidate = f"OCR-{get_next_val(SEQUENCE, slug=SLUG):05d}"
            if not frappe.db.exists("LogicX Order", {"ocr": candidate}):
                doc.ocr = candidate
                break
    else:
        frappe.throw(_("Choose Auto or Manual for OCR entry mode."))
