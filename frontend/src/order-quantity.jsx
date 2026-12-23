import { CheckCircle2Icon, CircleAlertIcon, CircleHelpIcon } from 'lucide-react'
import { childRowIssue, meaningfulRows } from './child-entry-grid'
import { orderQuantity } from './production-workflows'

const format = new Intl.NumberFormat('en-IN')

export default function OrderQuantitySummary({ values, table }) {
  const rows = meaningfulRows(values, table)[table.id]
  const entered = String(values.order_qty ?? '').trim()
  const ordered = orderQuantity(entered)
  const invalidQty = rows.some(row => orderQuantity(row.qty, 2147483647) === null)
  const total = invalidQty ? null : rows.reduce((sum, row) => sum + BigInt(row.qty), 0n)
  const issue = childRowIssue(table, values[table.id], values)
  let result
  let Icon = CircleAlertIcon
  if (issue) result = 'Not ready · ' + issue.message
  else if (ordered === null) {
    result = entered ? 'Invalid Order Quantity' : 'Not ready · Enter Order Quantity'
    Icon = CircleHelpIcon
  } else if (BigInt(ordered) === total) {
    result = 'Match'
    Icon = CheckCircle2Icon
  } else {
    result = ordered > total ? 'Short by ' + format.format(BigInt(ordered) - total) : 'Over by ' + format.format(total - BigInt(ordered))
  }
  return <div role="status" aria-atomic="true" className="mt-3 flex flex-wrap items-center gap-x-5 gap-y-1 border-t pt-3 text-sm tabular-nums">
    <span>Order Quantity <strong>{ordered === null ? '—' : format.format(ordered)}</strong></span>
    <span>Details Total <strong>{total === null ? '—' : format.format(total)}</strong></span>
    <span className="inline-flex items-center gap-1.5 font-medium"><Icon aria-hidden="true" size={16} />{result}</span>
  </div>
}
