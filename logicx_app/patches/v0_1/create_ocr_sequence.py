import frappe

from logicx_app.order_numbering import install_sequence


def execute():
    install_sequence()
    frappe.db.sql("""
        UPDATE `tabLogicX Order` SET ocr_mode = 'Manual'
        WHERE NULLIF(TRIM(ocr_mode),'') IS NULL AND NULLIF(TRIM(ocr),'') IS NOT NULL
    """)
