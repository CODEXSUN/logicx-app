import { request } from './api.js'
import { childValues, orderItems, writeFields } from './production-workflows.js'

// Keep the same server uniqueness key for every save attempt on a new Order.
export function orderRequestId() {
  if (crypto.randomUUID) return crypto.randomUUID()
  const bytes = crypto.getRandomValues(new Uint8Array(16))
  bytes[6] = (bytes[6] & 15) | 64
  bytes[8] = (bytes[8] & 63) | 128
  const hex = Array.from(bytes, byte => byte.toString(16).padStart(2, '0')).join('')
  return [hex.slice(0, 8), hex.slice(8, 12), hex.slice(12, 16), hex.slice(16, 20), hex.slice(20)].join('-')
}

export const productionMasters = [
  { label: 'Order', path: 'orders', fields: [
    { id: 'ocr', label: 'OCR / Order Control No', required: true },
    { id: 'order_name', label: 'Order Name', required: true },
    { id: 'buyer', label: 'Buyer', source: 'buyers', entryOnly: true },
    { id: 'style_no', label: 'Style', entryOnly: true },
    { id: 'order_qty', label: 'Order Quantity', entryOnly: true },
    { id: 'status', label: 'Status', type: 'select', required: true, defaultValue: 'Draft',
      options: ['Draft', 'In Production', 'Completed', 'Cancelled'].map(value => ({ label: value, value })) },
    orderItems,
  ] },
  { label: 'Machine', path: 'machines', fields: [
    { id: 'machine_id', label: 'Machine ID', generated: true },
    { id: 'machine_type', label: 'Machine Type', source: 'machineTypes', required: true },
    { id: 'sub_type', label: 'Sub Type' },
    { id: 'brand', label: 'Brand' },
    { id: 'mfg_date', label: 'Mfg Date', type: 'date' },
    { id: 'serial_no', label: 'Serial No' },
    { id: 'description', label: 'Description', type: 'textarea' },
    { id: 'equipment_label', label: 'Equipment Label' },
    { id: 'service_history', label: 'Service History', fields: [
      { id: 'service_date', label: 'Service Date', type: 'date', required: true },
      { id: 'details', label: 'Details', type: 'textarea', required: true },
      { id: 'serviced_by', label: 'Serviced By', required: true },
    ] },
  ] },
  { label: 'Labour', path: 'labours', fields: [
    { id: 'labour_name', label: 'Name', required: true },
    { id: 'skill', label: 'Skill' },
    { id: 'active', label: 'Active', type: 'checkbox', defaultValue: '1' },
    { id: 'labour_id', label: 'ID', required: true },
    { id: 'allocated_area', label: 'Allocated Area' },
  ] },
]

export function formValues(master, record = {}) {
  return Object.fromEntries(master.fields.map(field => [field.id,
    field.fields ? (record[field.id] || []).map(row => childValues(field.fields, row)) :
      field.generated ? record.name || '' : String(record[field.id] ?? field.defaultValue ?? ''),
  ]))
}

function resource(master) {
  return '/api/resource/' + encodeURIComponent('LogicX ' + master.label)
}

export const productionMasterApi = {
  async list(master) {
    const fields = ['name', ...master.fields.filter(field => !field.generated && !field.fields && !field.entryOnly).map(field => field.id)]
    const query = new URLSearchParams({ fields: JSON.stringify(fields), order_by: 'name asc', limit_page_length: '500' })
    const records = []
    for (let start = 0; ; start += 500) {
      query.set('limit_start', String(start))
      const page = await request(resource(master) + '?' + query)
      records.push(...page)
      if (page.length < 500) return records
    }
  },
  get(master, name) {
    return request(resource(master) + '/' + encodeURIComponent(name))
  },
  save(master, name, values) {
    const newOrder = master.path === 'orders' && !name
    const automatic = newOrder && values.ocr_mode === 'Auto'
    const fields = automatic ? master.fields.filter(field => field.id !== 'ocr') : master.fields
    const data = writeFields(fields, values)
    if (newOrder) {
      data.ocr_mode = values.ocr_mode
      data.ocr_request_id = values.ocr_request_id
    }
    const url = name ? resource(master) + '/' + encodeURIComponent(name) : resource(master)
    return request(url, { method: name ? 'PUT' : 'POST', body: JSON.stringify(data) })
  },
}
