import { selectableOptions } from './typed-masters'
import { Trash2Icon } from 'lucide-react'
import FormLookup from './form-lookup'
import { Button } from '@codexsun/ui/components/button'
import { wallTime } from './production-entry'
import { childValues, orderQuantity } from './production-workflows'

// Desired column widths in pixels at the smallest usable size. Larger tables share
// extra space proportionally, and wide station logs scroll inside their own region.
const layouts = {
  'Order Details': { row: 'order detail', widths: { size: 115, colour: 135, variant: 145, qty: 75 } },
  'Service History': { row: 'service record', widths: { service_date: 150, details: 275, serviced_by: 170 } },
  'Process Steps': { row: 'process step', widths: { production_process: 190, description: 245, planned_duration: 130, actual_duration: 125 } },
  'Assignments': { row: 'line assignment', widths: { production_process: 230, machine: 195 } },
  'Task Details': { row: 'task detail', widths: { size: 130, colour: 155, variant: 180, qty: 80 } },
  'Machine Logs': { row: 'machine log', widths: { machine: 150, job_mode: 140, labour: 165, production_process: 170,
    user: 180, bundle: 150, user_check_in_at: 205, user_check_out_at: 205, bundle_check_in_at: 205, bundle_check_out_at: 205 } },
}

function hasEntry(table, row) {
  return Boolean(row.name) || table.fields.some(field => String(row[field.id] ?? '').trim())
}

export function meaningfulRows(values, table) {
  return values && { ...values, [table.id]: values[table.id].filter(row => hasEntry(table, row)) }
}

export function blankChildRow(table) {
  return childValues(table.fields, Object.fromEntries(table.fields.map(field => [field.id, ''])))
}

function required(field, row) {
  return field.required || (row.job_mode === 'Job Started' && ['labour', 'production_process'].includes(field.id))
}

export function childRowIssue(table, rows, parent, plan) {
  if (table.minRows && !rows.some(row => hasEntry(table, row))) {
    return { id: rows.length ? table.id + '-' + rows[0].rowKey + '-' + table.fields[0].id : table.id + '-add',
      message: 'Add at least one row to ' + table.label + '.' }
  }
  for (const [index, row] of rows.entries()) {
    if (!hasEntry(table, row)) continue
    for (const field of table.fields) {
      const value = String(row[field.id] ?? '').trim()
      let message = ''
      if (required(field, row) && !value) message = (field.source || field.options ? 'Select ' : 'Enter ') + field.label + '.'
      if (field.type === 'count' && (!Number.isSafeInteger(Number(value)) || Number(value) < 1)) message = 'Enter a positive whole quantity.'
      if (table.label === 'Order Details' && field.id === 'qty' && orderQuantity(value, 2147483647) === null)
        message = 'Enter a positive whole quantity up to 2,14,74,83,647.'
      if (field.type === 'duration' && value && (!Number.isFinite(Number(value)) || Number(value) < 0)) message = 'Enter a non-negative duration in seconds.'
      if (table.id === 'assignments' && field.id === 'production_process' && plan && !plan.process_steps.some(step => step.production_process === value))
        message = 'Select a process from the production plan.'
      if (field.id === 'bundle' && row.job_mode === 'Job Started' && !parent.bundle) message = 'Select the parent bundle.'
      if (field.id.endsWith('_check_out_at') && value) {
        const start = row[field.id.replace('_check_out_at', '_check_in_at')]
        if (!start || wallTime(value) < wallTime(start))
          message = 'Check-out requires a check-in at or before it.'
      }
      if (message) return { id: table.id + '-' + row.rowKey + '-' + field.id, message: table.label + ', row ' + (index + 1) + ': ' + message }
    }
  }
  return null
}

export default function ChildEntryGrid({ table, rows, change, options, lookupError, retryLookups, issue, parent, plan, editable }) {
  const layout = layouts[table.label]
  const columns = table.fields.filter(field => !field.hidden)
  const width = Object.values(layout.widths).reduce((sum, pixels) => sum + pixels, editable ? 40 : 0)
  function focusCell(row) {
    const id = row ? table.id + '-' + row.rowKey + '-' + table.fields[0].id : table.id + '-add'
    requestAnimationFrame(() => document.getElementById(id)?.focus())
  }
  function addRow() {
    const row = blankChildRow(table)
    change([...rows, row])
    focusCell(row)
  }
  function removeRow(index) {
    const next = rows.filter((_, position) => position !== index)
    change(next)
    focusCell(next[index] || next[index - 1])
  }
  function setCell(key, field, value) {
    change(rows.map(row => row.rowKey === key ? { ...row, [field]: value } : row))
  }
  return <div className="lx-child-grid">
    <div className="lx-child-scroll"><table style={{ minWidth: width }} aria-label={table.label} data-child-table={table.id}>
      <colgroup>{columns.map(field => <col key={field.id} style={{width: 100 * layout.widths[field.id] / width + '%'}} />)}
        {editable && <col style={{width: 100 * 40 / width + '%'}} />}</colgroup>
      <thead><tr>{columns.map(field => <th key={field.id} scope="col">{field.label}</th>)}
        {editable && <th scope="col"><span className="sr-only">Remove row</span></th>}</tr></thead>
      <tbody>{rows.map((row, index) => <tr key={row.rowKey}>{columns.map(field => {
        const id = table.id + '-' + row.rowKey + '-' + field.id
        const label = field.label + ', row ' + (index + 1)
        const invalid = issue?.id === id
        const update = value => setCell(row.rowKey, field.id, value)
        const orderQtyCell = table.label === 'Order Details' && field.id === 'qty'
        const inherited = field.id === 'bundle' && row.job_mode === 'Job Started'
        const value = inherited ? parent.bundle : row[field.id]
        let choices = field.options || options[field.source] || []
        if (table.id === 'assignments' && field.id === 'production_process')
          choices = choices.filter(item => plan?.process_steps?.some(step => step.production_process === item.value))
        if (field.id === 'bundle') choices = choices.filter(item => item.value === parent.bundle)
        return <td key={field.id}>{!editable || inherited ? <span id={id}>{choices.find(item => item.value === value)?.label || value || '—'}</span> :
          field.source || field.options ? <div className="flex items-center"><FormLookup id={id} label={label} placeholder={'Select ' + field.label.toLowerCase()}
            loading={Boolean(field.source && !options[field.source] && !lookupError)}
            error={field.source && lookupError} onRetry={retryLookups}
            options={selectableOptions(choices, value)} value={value} invalid={invalid} required={required(field, row)} onValueChange={update} />
            {!required(field, row) && value && <button type="button" aria-label={'Clear ' + label} onClick={() => update('')}>×</button>}</div> : field.type === 'textarea' ?
          <textarea id={id} rows={1} aria-label={label} aria-required={field.required} aria-invalid={invalid || undefined}
            value={row[field.id]} onChange={e => update(e.target.value)} /> : <input id={id} aria-label={label} aria-invalid={invalid || undefined}
            type={orderQtyCell ? 'text' : ['count', 'duration'].includes(field.type) ? 'number' : field.type || 'text'}
            inputMode={orderQtyCell ? 'numeric' : undefined} step={field.type === 'count' ? 1 : ['duration','datetime-local'].includes(field.type) ? 'any' : undefined}
            aria-required={field.required || undefined} value={row[field.id]} onChange={e => update(e.target.value)} />}</td>
      })}{editable && <td><button type="button" aria-label={'Remove row ' + (index + 1)}
        title={'Remove ' + layout.row} onClick={() => removeRow(index)}><Trash2Icon size={15} /></button></td>}</tr>)}</tbody>
    </table></div>
    {issue && <p role="alert">{issue.message}</p>}
    {editable && <Button id={table.id + '-add'} type="button" variant="outline" size="sm" title={'Add ' + layout.row} onClick={addRow}>Add row</Button>}
    {!editable && !rows.length && <p>No rows.</p>}
  </div>
}
