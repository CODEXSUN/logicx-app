import frappe


def execute():
    # A mix of blank and present styles is also ambiguous.
    rows = frappe.db.sql("""
        SELECT d.parent, MIN(TRIM(d.style_no)) AS style_no
        FROM `tabLogicX Order Detail` d
        WHERE d.parenttype='LogicX Order' AND d.parentfield='items'
        GROUP BY d.parent
        HAVING COUNT(*) = COUNT(NULLIF(TRIM(d.style_no),''))
           AND COUNT(DISTINCT TRIM(d.style_no)) = 1
    """, as_dict=True)
    for row in rows:
        frappe.db.sql("""
            UPDATE `tabLogicX Order` SET style_no=%s
            WHERE name=%s AND NULLIF(TRIM(style_no),'') IS NULL
        """, (row.style_no, row.parent))
