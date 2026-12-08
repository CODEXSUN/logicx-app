import OrderOcr from './order-ocr'
import { orderQuantity } from './production-workflows'
import OrderQuantitySummary from './order-quantity'
import { selectableOptions } from './typed-masters'
import LoadingIndicator from './loading-indicator'
import { PencilIcon, EyeIcon } from 'lucide-react'
import { useEntryGuard } from './entry-guard'
import { useEffect, useState } from 'react'
import { Route, Routes, useNavigate, useParams } from 'react-router-dom'
import ChildEntryGrid, { meaningfulRows, childRowIssue, blankChildRow } from './child-entry-grid'
import EntryForm from './entry-form'
import { createDataTableColumnHelper, DataTableBlock, DataTableRowActions } from '@codexsun/ui/blocks/table'
import { Button } from '@codexsun/ui/components/button'
import { Input } from '@codexsun/ui/components/input'
import FormLookup from './form-lookup'
import { lineMasterApi } from './api'
import { MasterEntryAccess, useMasterPermission } from './master-access'
import { formValues, orderRequestId, productionMasterApi, productionMasters } from './production-masters'
import { detailOptions, lookupLabel, useParentDocument, useReferences, validateTransaction } from './production-entry'

function recordPath(master, name) {
  return '/' + master.path + '/' + encodeURIComponent(name)
}

function display(field, value) {
  if (field.type === 'checkbox') return String(value) === '1' ? 'Yes' : 'No'
  return value || '—'
}

function useMasterLookups(master, editable) {
  const [options, setOptions] = useState([])
  const [error, setError] = useState('')
  const [attempt, setAttempt] = useState(0)
  useEffect(() => {
    let read
    if (master.path === 'labours' && editable) {
      read = lineMasterApi.list(['area']).then(rows => [...new Set(rows.map(row => row.area?.trim()).filter(Boolean))].sort())
    } else return
    let current = true
    setError('')
    read.then(result => { if (current) setOptions(result) })
      .catch(failure => { if (current) setError(failure.message) })
    return () => { current = false }
  }, [master, editable, attempt])
  return { options, error, retry: () => setAttempt(value => value + 1) }
}

function Notice({ error, retry }) {
  if (!error) return null
  return <div role="alert" className="mb-4 rounded-md border border-destructive/40 p-3 text-sm text-destructive">
    {error} {retry && <Button variant="outline" onClick={retry}>Retry</Button>}
  </div>
}

function MasterList({ master, setHeaderAction }) {
  const navigate = useNavigate()
  const upsert = productionMasters.includes(master)
  const doctype = upsert ? 'LogicX ' + master.label : null
  const write = useMasterPermission(doctype, 'write')
  const create = useMasterPermission(doctype, 'create')
  const open = record => navigate(recordPath(master, record.name) + (upsert ? '/edit' : ''))
  const lookups = useMasterLookups(master, false)
  const refs = useReferences(master, false)
  const [records, setRecords] = useState(null)
  const [error, setError] = useState('')
  const [attempt, setAttempt] = useState(0)
  useEffect(() => {
    let current = true
    setError('')
    setRecords(null)
    productionMasterApi.list(master).then(rows => { if (current) setRecords(rows) })
      .catch(failure => { if (current) setError(failure.message) })
    return () => { current = false }
  }, [master, attempt])
  useEffect(() => {
    setHeaderAction(!upsert || create.allowed ? { label: 'New ' + master.label, onSelect: () => navigate('/' + master.path + '/new') } : null)
    return () => setHeaderAction(null)
  }, [master, navigate, setHeaderAction, upsert, create.allowed])

  const helper = createDataTableColumnHelper()
  const listFields = master.fields.filter(field => !field.fields && !field.entryOnly)
  const label = (field, value) => lookupLabel(refs.options, field, display(field, value))
  const columns = listFields.map((field, index) => helper.accessor(field.generated ? 'name' : field.id, {
    header: field.label,
    cell: ({ row, getValue }) => <div data-field-label={field.label}>{index === 0 && (!upsert || write.allowed) ?
      <button className="font-medium hover:underline" onClick={() => open(row.original)}>{label(field, getValue())}</button>
      : label(field, getValue())}</div>,
  }))
  if (!upsert || write.allowed) columns.push(helper.display({ id: 'actions', header: 'Actions', cell: ({ row }) =>
    <DataTableRowActions label={'Actions for ' + row.original.name} actions={[
      ...(!upsert ? [{ id: 'view', icon: <EyeIcon className="size-4" aria-hidden="true" />, label: 'View', onSelect: () => open(row.original) }] : []),
      { id: 'edit', icon: <PencilIcon className="size-4" aria-hidden="true" />, label: 'Edit', onSelect: () => navigate('/' + master.path + '/' + encodeURIComponent(row.original.name) + '/edit') },
    ]} />,
  }))
  return <main className="lx-record-content logicx-master-list">
    <Notice error={error} retry={() => setAttempt(attempt + 1)} />
    <Notice error={write.error || create.error} retry={write.error ? write.retry : create.retry} />
    <Notice error={lookups.error} retry={lookups.retry} />
    <Notice error={refs.error} retry={refs.retry} />
    {!records && !error && <LoadingIndicator label={`Loading ${master.label} list…`} />}
    {records && <DataTableBlock onRowClick={upsert && write.allowed ? open : undefined} columns={columns} data={records} getRowId={record => record.name}
      getSearchText={record => listFields.map(f => label(f, record[f.generated ? 'name' : f.id])).join(' ')}
      itemLabel="records" pageWidth="full" fixedListPages
      emptyMessage={'No ' + master.label.toLowerCase() + ' records found.'} />}
  </main>
}

function MasterRecord({ master, mode, name, setHeaderAction }) {
  const navigate = useNavigate()
  const create = mode === 'new'
  const newOrder = create && master.path === 'orders'
  const editable = mode !== 'view'
  const gridField = master.fields.find(field => field.fields)
  const [gridIssue, setGridIssue] = useState(null)
  const [values, setValues] = useState(() => {
    const defaults = formValues(master)
    if (newOrder) Object.assign(defaults, { ocr_mode: 'Auto', ocr_request_id: orderRequestId() })
    if (create && gridField) defaults[gridField.id] = [blankChildRow(gridField)]
    return defaults
  })
  const [initial, setInitial] = useState(create ? values : null)
  const [error, setError] = useState('')
  const [attempt, setAttempt] = useState(0)
  const lookups = useMasterLookups(master, editable)
  const refs = useReferences(master, true, create && !['bundle-inwards', 'productions'].includes(master.path))
  const orderParent = useParentDocument('orders', ['productions', 'bundle-inwards'].includes(master.path) && values.order)
  const planParent = useParentDocument('plans', values.production_plan)
  const sourceRows = detailOptions(orderParent.doc, refs.options)
  const selectedRow = sourceRows.find(option => option.value === values.order_detail)?.record
  const bundles = (refs.options.bundles || []).filter(option => option.record.order === values.order)
  const selectedBundle = bundles.find(option => option.value === values.bundle)?.record
  const [saving, setSaving] = useState(false)
  const guard = useEntryGuard(gridField ? meaningfulRows(values, gridField) : values, gridField ? meaningfulRows(initial, gridField) : initial, saving)
  const base = '/' + master.path
  const formId = master.path + '-form'

  useEffect(() => {
    if (create) return
    let current = true
    setError('')
    productionMasterApi.get(master, name).then(record => {
      if (!current) return
      const next = formValues(master, record)
      setValues(next)
      setInitial(next)
    }).catch(failure => { if (current) setError(failure.message) })
    return () => { current = false }
  }, [master, name, create, attempt])
  useEffect(() => {
    const title = master.label + ' / ' + (create ? 'New' : editable ? 'Edit' : name)
    setHeaderAction(!initial ? null : editable ? {
      title, label: saving ? 'Saving…' : 'Save', disabled: saving, entry: true,
      onSelect: () => document.getElementById(formId)?.requestSubmit(),
    } : { title, label: 'Edit', onSelect: () => navigate(base + '/' + encodeURIComponent(name) + '/edit') })
    return () => setHeaderAction(null)
  }, [master, initial, name, create, editable, saving, base, formId, navigate, setHeaderAction])

  async function save(next) {
    if (gridField) {
      const issue = childRowIssue(gridField, next[gridField.id], next, planParent.doc)
      setGridIssue(issue)
      if (issue) {
        // MasterForm briefly disables its fieldset while the submit promise settles.
        requestAnimationFrame(() => document.getElementById(issue.id)?.focus())
        return
      }
      next = meaningfulRows(next, gridField)
    }
    setSaving(true)
    setError('')
    try {
      validateTransaction(next, selectedRow, selectedBundle, planParent.doc)
      const record = await productionMasterApi.save(master, create ? null : name, next)
      guard.saved()
      if (productionMasters.includes(master)) navigate(base, { replace: true })
      else navigate(recordPath(master, record.name))
    } catch (failure) {
      if (newOrder && /ocr_request_id|Order Creation Request ID/i.test(failure.message) && /duplicate|unique|already/i.test(failure.message)) {
        setError('This order was already created. Check the Order list for its saved OCR.')
        return
      }
      const duplicateOcr = master.path === 'orders' && (!create || next.ocr_mode === 'Manual')
        && /ocr|order control/i.test(failure.message) && /duplicat|unique|already/i.test(failure.message)
      setError(duplicateOcr ? 'An order already uses this OCR. Enter a different OCR and save again.' : failure.message)
    } finally { setSaving(false) }
  }
  function update(key, value) {
    setValues(current => {
      const next = { ...current, [key]: value }
      if (key === 'production_plan' && current.production_plan !== value) {
        next.order = refs.options.plans?.find(option => option.value === value)?.record.order || ''
        next.assignments = current.assignments.map(row => ({ ...row, production_process: '' }))
      }
      if (key === 'order' && current.order !== value) {
        if (master.path === 'bundle-inwards') Object.assign(next, { order_detail: '', size: '', colour: '', variant: '', qty: '' })
        if (master.path === 'productions') Object.assign(next, { bundle: '', line_planning: '', style_no: '', colour: '', qty: '',
          machine_logs: current.machine_logs.map(row => ({ ...row, bundle: '' })) })
      }
      if (key === 'order_detail') {
        const row = sourceRows.find(option => option.value === value)?.record
        if (row) Object.assign(next, { size: row.size, colour: row.colour, variant: row.variant || '', qty: String(row.qty) })
      }
      if (key === 'bundle') {
        const bundle = bundles.find(option => option.value === value)?.record
        const row = orderParent.doc?.items?.find(item => item.name === bundle?.order_detail)
        Object.assign(next, { colour: bundle?.colour || '', qty: '',
          style_no: bundle ? row?.style_no?.trim() || orderParent.doc?.style_no?.trim() || '' : '',
          machine_logs: current.machine_logs.map(log => ({ ...log, bundle: '' })) })
      }
      return next
    })
  }
  function shown(field) {
    if (field.id === 'qty' && master.path === 'production-tasks' && editable) {
      return String(values.items.reduce((sum, row) => sum + (Number(row.qty) || 0), 0))
    }
    if (field.id === 'order_no' && editable) {
      return refs.options.orders?.find(option => option.value === values.order)?.record.ocr || values.order_no
    }
    if (field.id === 'order' && field.derived) {
      const order = planParent.doc?.order || values.order
      return lookupLabel(refs.options, field, order)
    }
    if (field.id === 'order_detail') return sourceRows.find(option => option.value === values.order_detail)?.label || values.order_detail
    return lookupLabel(refs.options, field, values[field.id])
  }
  function childEditor(field, isEditable) {
    return <ChildEntryGrid table={field} rows={values[field.id]} options={refs.options} lookupError={refs.error} retryLookups={refs.retry} issue={gridIssue}
      parent={values} plan={planParent.doc} editable={isEditable}
      change={rows => { setGridIssue(null); update(field.id, rows) }} />
  }
  function renderField(field, { id, value, onChange, invalid }) {
    if (master.path === 'orders' && !create && field.id === 'ocr') return <Input id={id} value={value} readOnly />
    if (newOrder && field.id === 'ocr') return <OrderOcr id={id} mode={values.ocr_mode}
      changeMode={mode => update('ocr_mode', mode)} value={value} onChange={onChange} invalid={invalid} />
    if (field.id === 'order_qty') return <Input id={id} inputMode="numeric" value={value}
      aria-invalid={invalid || (Boolean(value) && orderQuantity(value) === null)} onChange={event => onChange(event.target.value)} />
    if (field.fields) return master.path === 'orders' ? <>{childEditor(field, true)}
      <OrderQuantitySummary table={field} values={values} /></> : childEditor(field, true)
    if (field.derived) return <Input id={id} value={shown(field) || ''} readOnly tabIndex={-1} />
    if (field.source || field.id === 'order_detail') {
      const options = field.id === 'order_detail' ? sourceRows : field.id === 'bundle' ? bundles :
        field.id === 'line_planning' ? refs.options.linePlans?.filter(option => option.record.order === values.order) : refs.options[field.source]
      const needsOrder = ['order_detail', 'bundle'].includes(field.id)
      return <div className="flex gap-1"><FormLookup id={id} label={field.label} required={field.required} invalid={invalid}
        disabled={(needsOrder && !orderParent.doc) || (field.id === 'line_planning' && !values.order)}
        loading={Boolean(field.source && !refs.options[field.source] && !refs.error)}
        error={field.source && refs.error} onRetry={refs.retry}
        value={value} options={selectableOptions(options, value)} onValueChange={onChange} />
        {!field.required && value && <Button type="button" variant="outline" onClick={() => onChange('')}>Clear</Button>}</div>
    }
    if (field.type === 'count') return <Input id={id} type="number" min="1" step="1" max={selectedRow?.qty || selectedBundle?.qty}
      value={value} aria-required={field.required} aria-invalid={invalid} onChange={event => onChange(event.target.value)} />
    if (field.type === 'target') return <Input id={id} type="number" min="0" step="1" value={value} onChange={event => onChange(event.target.value)} />
    if (field.generated) return <Input id={id} value={value} placeholder="Assigned on save" readOnly tabIndex={-1} />
    if (field.type === 'checkbox') return <input id={id} type="checkbox" checked={value === '1'}
      onChange={event => onChange(event.target.checked ? '1' : '0')} />
    if (field.id === 'allocated_area') return <FormLookup id={id} label={field.label} value={value}
      allowCustom options={lookups.options.map(area => ({ value: area, label: area }))} onValueChange={onChange} />
  }
  return <main className="lx-record-content" data-wide={Boolean(gridField) || undefined}>
    <Notice error={error} retry={initial ? undefined : () => setAttempt(attempt + 1)} />
    <Notice error={lookups.error} retry={lookups.retry} />
    <Notice error={refs.error} retry={refs.retry} />
    <Notice error={orderParent.error} retry={orderParent.retry} />
    <Notice error={planParent.error} retry={planParent.retry} />
    {!initial && !error && <LoadingIndicator label={`Loading ${master.label}…`} />}
    {initial && (editable ? <EntryForm formId={formId} fields={newOrder && values.ocr_mode === 'Auto' ? master.fields.map(field => field.id === 'ocr' ? { ...field, required: false } : field) : master.fields} values={values}
      title={(create ? 'New ' : 'Edit ') + master.label} renderField={renderField}
      onValueChange={update} onSubmit={save} /> :
      <section className="space-y-5">
        <Button variant="outline" onClick={() => navigate(base)}>Back to list</Button>
        <dl className="grid gap-5 rounded-lg border p-6 sm:grid-cols-2">{master.fields.map(field =>
          <div key={field.id}><dt className="text-sm text-muted-foreground">{field.label}</dt>
            <dd className="mt-1 whitespace-pre-wrap">{field.fields ? childEditor(field, false) :
              display(field, shown(field))}</dd></div>)}</dl>
      </section>)}
  </main>
}

function RecordRoute(props) {
  const { name } = useParams()
  const record = <MasterRecord key={JSON.stringify([props.master.path, props.mode, name])} {...props} name={name} />
  if (!productionMasters.includes(props.master)) return record
  return <MasterEntryAccess doctype={'LogicX ' + props.master.label} base={'/' + props.master.path}
    mode={props.mode === 'view' ? 'legacy' : props.mode}>{record}</MasterEntryAccess>
}

export default function ProductionMasterRoutes({ master, setHeaderAction }) {
  const props = { master, setHeaderAction }
  return <Routes>
    <Route index element={<MasterList {...props} />} />
    <Route path="new" element={<RecordRoute {...props} mode="new" />} />
    <Route path=":name/edit" element={<RecordRoute {...props} mode="edit" />} />
    <Route path=":name" element={<RecordRoute {...props} mode="view" />} />
  </Routes>
}
