import { lookupTypes } from './typed-masters.js'
import { generalMasterApi, request } from './api.js'

const data = (id, label, required = false) => ({ id, label, required })
const link = (id, label, source, required = true) => ({ id, label, source, required })
const derived = (id, label, source) => ({ id, label, source, derived: true })
const generated = (id, label) => ({ id, label, generated: true })
const table = (id, label, fields, minRows = 0) => ({ id, label, fields, minRows })
const select = (id, label, choices) => ({
  id, label, type: 'select', required: true, defaultValue: choices[0],
  options: choices.map(value => ({ label: value, value })),
})
const order = link('order', 'Order', 'orders')
const quantity = { id: 'qty', label: 'Qty', type: 'count', required: true }
const process = link('production_process', 'Production Process', 'processes')
const itemFields = [link('size', 'Size', 'sizes'), link('colour', 'Colour', 'colours'), data('variant', 'Variant'), quantity]
export const orderItems = table('items', 'Order Details', [...itemFields, { ...data('style_no', 'Style No'), hidden: true }])
const logFields = [
  link('machine', 'Machine', 'machines'), select('job_mode', 'Job Mode', ['Job Started', 'Maintenance']),
  link('labour', 'Labour', 'labours', false), link('production_process', 'Production Process', 'processes', false),
  link('user', 'User', 'users'), link('bundle', 'Bundle No', 'bundles', false),
  ...['user', 'bundle'].flatMap(subject => ['in', 'out'].map(direction => ({
    id: subject + '_check_' + direction + '_at', type: 'datetime-local',
    label: (subject === 'user' ? 'User' : 'Bundle') + (direction === 'in' ? ' Check-in' : ' Check-out') + ' (site time)',
  }))),
]

export const transactions = [
  { label: 'Production Plan', path: 'production-plans', fields: [
    generated('plan_id', 'Plan ID'), order, link('production_manager', 'Production Manager', 'users'),
    table('process_steps', 'Process Steps', [process, { ...data('description', 'Description', true), type: 'textarea' },
      { id: 'planned_duration', label: 'Planned Duration (seconds)', type: 'duration', required: true },
      { id: 'actual_duration', label: 'Actual Duration (seconds)', type: 'duration' }], 1),
  ] },
  { label: 'Line Planning', path: 'line-plannings', fields: [
    { id: 'planning_date', label: 'Planning Date', type: 'date', required: true },
    link('production_plan', 'Production Plan', 'plans'), derived('order', 'Order', 'orders'), derived('order_no', 'Order No'),
    link('line', 'Line', 'lines'), table('assignments', 'Assignments', [process, link('machine', 'Machine', 'machines')], 1),
    data('shift', 'Shift'), { id: 'target_qty', label: 'Target Qty', type: 'target' },
  ] },
  { label: 'Bundle Inward', path: 'bundle-inwards', fields: [
    generated('bundle_id', 'Bundle No'), select('mode', 'Mode', ['New Inward']), order,
    { ...data('order_detail', 'Order Detail', true), type: 'lookup' },
    derived('size', 'Size', 'sizes'), derived('colour', 'Colour', 'colours'), derived('variant', 'Variant'), quantity,
  ] },
  { label: 'Production Task', path: 'production-tasks', fields: [
    generated('task_id', 'Task ID'), order, derived('order_no', 'Order No'), derived('qty', 'Total Qty'),
    data('style_no', 'Style No'), { ...data('description', 'Description'), type: 'textarea' },
    table('items', 'Task Details', itemFields, 1),
  ] },
  { label: 'Production', path: 'productions', fields: [
    order, link('bundle', 'Bundle No', 'bundles'), data('style_no', 'Style No'),
    derived('colour', 'Colour', 'colours'), quantity, table('machine_logs', 'Machine Logs', logFields),
    link('line_planning', 'Line Planning', 'linePlans', false),
    select('output_status', 'Output Status', ['Process Activity', 'Final Accepted']),
    derived('accepted_at', 'Accepted At (site time)'),
  ] },
]

// Frappe links persist document names. Lookup labels use the operators' identifiers.
const sources = {
  orders: ['LogicX Order', ['ocr', 'order_name']],
  users: ['User', ['full_name']],
  machines: ['LogicX Machine', ['name', 'equipment_label', 'brand']], labours: ['LogicX Labour', ['labour_id', 'labour_name']],
  linePlans: ['LogicX Line Planning', ['name', 'order', 'order_no', 'line', 'planning_date', 'shift']],
  lines: ['LX Line Master', ['line_no', 'line_name']],
  plans: ['LogicX Production Plan', ['name', 'order']], bundles: ['LogicX Bundle Inward', ['name', 'order', 'order_detail', 'colour', 'qty']],
}

export async function fetchOptions(source, activeOnly = false) {
  const type = lookupTypes[source]
  if (type) {
    const rows = await generalMasterApi.list(type, ['name', 'type', 'master_name', 'active'], activeOnly ? 1 : undefined)
    return rows.filter(row => row.type === type && (!activeOnly || Number(row.active) === 1)).map(record => ({
      value: record.name, label: record.master_name, inactive: !Number(record.active), record,
    }))
  }
  const [doctype, fields] = sources[source]
  const params = new URLSearchParams({ fields: JSON.stringify([...new Set(['name', ...fields])]), order_by: 'name asc', limit_page_length: '500' })
  if (source === 'users') params.set('filters', JSON.stringify([['enabled', '=', 1], ['name', '!=', 'Guest']]))
  const options = []
  for (let start = 0; ; start += 500) {
    params.set('limit_start', String(start))
    const page = await request('/api/resource/' + encodeURIComponent(doctype) + '?' + params)
    for (const record of page) {
      const labels = source === 'linePlans' ? [record.order_no, record.line, record.planning_date, record.shift, record.name].filter(Boolean) :
        ['bundles', 'plans'].includes(source) ? [record.name] : fields.map(key => record[key]).filter(Boolean)
      if (source === 'users' && !labels.includes(record.name)) labels.push(record.name)
      options.push({ value: record.name, label: labels.join(' · '), record })
    }
    if (page.length < 500) return options
  }
}

export function relatedRecord(source, name) {
  return request('/api/resource/' + encodeURIComponent(sources[source][0]) + '/' + encodeURIComponent(name))
}

let unsavedRows = 0
export function childValues(fields, row = {}) {
  const next = { rowKey: row.name || 'draft-row-' + (++unsavedRows) }
  if (row.name) next.name = row.name
  for (const field of fields) {
    const value = String(row[field.id] ?? field.defaultValue ?? '')
    next[field.id] = field.type === 'datetime-local' ? value.replace(' ', 'T') : value
  }
  return next
}

export function orderQuantity(value, maximum = Number.MAX_SAFE_INTEGER) {
  const text = String(value ?? '').trim()
  const count = Number(text)
  return /^\d+$/.test(text) && count >= 1 && count <= maximum ? count : null
}

export function writeFields(fields, values) {
  const result = {}
  for (const field of fields) {
    if (field.generated || field.derived) continue
    if (field.hidden) {
      if (values.name && values[field.id] != null) result[field.id] = values[field.id]
      continue
    }
    if (field.fields) {
      const rows = values[field.id] || []
      if (rows.length < field.minRows) throw new Error('Add at least one row to ' + field.label + '.')
      result[field.id] = rows.map((row, index) => {
        try {
          const payload = writeFields(field.fields, row)
          if (field.id === 'machine_logs' && row.job_mode === 'Job Started') payload.bundle = values.bundle
          return { ...(row.name && { name: row.name }), ...payload }
        }
        catch (error) { throw new Error(field.label + ', row ' + (index + 1) + ' — ' + error.message) }
      })
      continue
    }
    const value = String(values[field.id] ?? '').trim()
    if (field.required && !value) throw new Error(field.label + ' is required.')
    if (field.type === 'count' && (!Number.isSafeInteger(Number(value)) || Number(value) < 1)) {
      throw new Error(field.label + ' must be a positive whole number.')
    }
    if (field.type === 'target' && value && (!Number.isSafeInteger(Number(value)) || Number(value) < 0)) {
      throw new Error('Target Qty must be a non-negative whole number.')
    }
    if (field.type === 'duration' && value && (!Number.isFinite(Number(value)) || Number(value) < 0)) {
      throw new Error(field.label + ' must be a non-negative duration in seconds.')
    }
    if (field.id === 'order_qty') {
      const parsed = orderQuantity(value)
      if (value && parsed === null) throw new Error('Order Quantity must be a positive whole number within the supported range.')
      result[field.id] = parsed === null ? null : String(parsed)
    } else if (field.type === 'checkbox') result[field.id] = Number(value === '1')
    else if (['count', 'target', 'duration'].includes(field.type)) result[field.id] = value ? Number(value) : null
    else if (field.type === 'datetime-local') result[field.id] = value.replace('T', ' ') || null
    else if (field.type === 'date') result[field.id] = value || null
    else result[field.id] = value
  }
  return result
}
