import LoadingIndicator from './loading-indicator'
import { PencilIcon, CircleOffIcon } from 'lucide-react'
import { useEntryGuard } from './entry-guard'
import { useEffect, useRef, useState } from 'react'
import { Route, Routes, useNavigate, useLocation, useParams } from 'react-router-dom'
import EntryForm from './entry-form'
import { createDataTableColumnHelper, DataTableBlock, DataTableFilterMenu, DataTableRowActions } from '@codexsun/ui/blocks/table'
import { Button } from '@codexsun/ui/components/button'
import { Badge } from '@codexsun/ui/components/badge'
import { generalMasterApi } from './api'
import { MasterEntryAccess, useMasterPermission } from './master-access'
import { legacyMasterTypes, typeQuery } from './typed-masters'
import GeneralMasterHead from './general-master-head'
import { buildGeneralMasterFilterOptions, filterGeneralMasters } from './general-master-filters.mjs'

export const empty = { type: '', master_name: '', description: '', active: 'Active', tag: '' }
export const fields = [
  { id: 'type', label: 'Master Head', required: true, placeholder: 'Select an existing Value under Type.' },
  { id: 'master_name', label: 'Value', required: true },
  { id: 'description', label: 'Description', type: 'textarea' },
  { id: 'active', label: 'Active', type: 'select', options: [{ label: 'Active', value: 'Active' }, { label: 'Inactive', value: 'Inactive' }] },
  { id: 'tag', label: 'Tag' },
]

function ErrorNotice({ error, retry }) {
  return error ? <div role="alert" className="m-4 rounded-md border border-destructive/40 p-3 text-sm text-destructive">
    <p>{error}</p>{retry && <Button onClick={retry} variant="outline">Retry</Button>}
  </div> : null
}

function GeneralMasterList({ setHeaderAction, type }) {
  const navigate = useNavigate()
  const write = useMasterPermission('LX General Master', 'write')
  const create = useMasterPermission('LX General Master', 'create')
  const [records, setRecords] = useState([])
  const [status, setStatus] = useState('')
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')

  async function load() {
    setError('')
    try {
      const rows = await generalMasterApi.list()
      setRecords(rows)
    }
    catch (failure) { setError(failure.message) }
    finally { setLoading(false) }
  }

  useEffect(() => { load() }, [])
  useEffect(() => {
    setHeaderAction(create.allowed ? { label: 'New general master', onSelect: () => navigate('/general-masters/new' + typeQuery(type)) } : null)
    return () => setHeaderAction(null)
  }, [navigate, setHeaderAction, create.allowed, type])

  async function deactivate(record) {
    try { await generalMasterApi.deactivate(record.name); await load() }
    catch (failure) { setError(failure.message) }
  }

  const helper = createDataTableColumnHelper()
  const open = record => navigate(`/general-masters/${encodeURIComponent(record.name)}/edit` + typeQuery(type))
  const heads = [...new Set([...Object.values(legacyMasterTypes), ...records.map(record => record.type).filter(Boolean)])].sort((a, b) => a.localeCompare(b))
  const headCount = records.filter(record => record.type === type).length
  const visibleRecords = filterGeneralMasters(records, type, status)
  const columns = ['type', 'master_name', 'description', 'active', 'tag'].map(key => helper.accessor(key, {
    header: fields.find(field => field.id === key).label,
    cell: ({ row }) => <div data-field-label={fields.find(field => field.id === key).label}>{key === 'master_name' && write.allowed
      ? <button className="text-left font-medium underline-offset-4 hover:underline" onClick={() => open(row.original)}>{row.original.master_name}</button>
      : key === 'active' ? (row.original.active ? 'Active' : 'Inactive') : row.original[key] || '—'}</div>,
  }))
  if (write.allowed) columns.push(helper.display({ id: 'actions', header: 'Actions', cell: ({ row }) =>
    <DataTableRowActions label={`Actions for ${row.original.master_name}`} actions={[
      { id: 'edit', icon: <PencilIcon className="size-4" aria-hidden="true" />, label: 'Edit', onSelect: () => open(row.original) },
      ...(row.original.active ? [{ id: 'deactivate', icon: <CircleOffIcon className="size-4" aria-hidden="true" />, label: 'Deactivate', onSelect: () => deactivate(row.original) }] : []),
    ]} />,
  }))

  return <div className="lx-record-content logicx-master-list logicx-general-list">
    <ErrorNotice error={error || write.error || create.error} retry={error ? load : write.error ? write.retry : create.retry} />
    {loading ? <LoadingIndicator label="Loading general masters…" /> :
      <DataTableBlock onRowClick={write.allowed ? open : undefined} columns={columns} data={visibleRecords} getRowId={record => record.name}
        getSearchText={record => fields.map(field => field.id === 'active' ? (record.active ? 'Active' : 'Inactive') : String(record[field.id] ?? '')).join(' ')}
        getColumnSearchValue={(record, columnId) => columnId === 'active' ? (record.active ? 'Active' : 'Inactive') : String(record[columnId] ?? '')}
        toolbarFilters={<div className="flex items-center gap-2">
          {type ? <Badge className="h-8 gap-2 rounded-md border bg-muted/50 px-2.5 text-foreground" variant="outline">
            <span>{type}</span><span className="rounded-full bg-muted px-1.5 text-xs tabular-nums">{headCount}</span>
            <button aria-label={`Clear ${type} filter`} className="text-muted-foreground hover:text-foreground" onClick={() => navigate('/general-masters')} type="button">×</button>
          </Badge> : null}
          {status ? <Badge className="h-8 gap-2 rounded-md border bg-muted/50 px-2.5 text-foreground" variant="outline">
            <span>{status === 'active' ? 'Active' : 'Inactive'}</span>
            <span className="rounded-full bg-muted px-1.5 text-xs tabular-nums">{visibleRecords.length}</span>
            <button aria-label={`Clear ${status} status filter`} className="text-muted-foreground hover:text-foreground" onClick={() => setStatus('')} type="button">×</button>
          </Badge> : null}
          <DataTableFilterMenu label="Filters" title="Filter options" activeCount={(type ? 1 : 0) + (status ? 1 : 0)}
            onClear={() => { setStatus(''); navigate('/general-masters') }}
            onSelect={value => value.startsWith('status:')
              ? setStatus(value.slice('status:'.length))
              : navigate('/general-masters' + typeQuery(value))}
            options={buildGeneralMasterFilterOptions(records, heads, type, status)} />
        </div>}
        itemLabel="general masters" pageWidth="full"
        fixedListPages
        emptyMessage="No general masters found." />}
  </div>
}

function GeneralMasterRecord({ create = false, setHeaderAction, type }) {
  const { name } = useParams()
  const navigate = useNavigate()
  const [values, setValues] = useState(empty)
  const [initial, setInitial] = useState(empty)
  const [loading, setLoading] = useState(!create)
  const [loaded, setLoaded] = useState(create)
  const [saving, setSaving] = useState(false)
  const savingRef = useRef(false)
  const [error, setError] = useState('')
  const guard = useEntryGuard(values, initial, saving)
  const editable = true
  const fixedType = type || (name && Object.values(legacyMasterTypes).includes(initial.type) ? initial.type : '')

  async function load() {
    setError('')
    try {
      const record = await generalMasterApi.get(name)
      if (type && record.type !== type) throw new Error('This record belongs to a different Master Head.')
      const next = Object.fromEntries(Object.keys(empty).map(key => [key, String(record[key] ?? empty[key])]))
      next.active = record.active ? 'Active' : 'Inactive'
      setValues(next)
      setInitial(next)
      setLoaded(true)
    } catch (failure) { setLoaded(false); setError(failure.message) }
    finally { setLoading(false) }
  }

  useEffect(() => {
    if (create) { setValues({ ...empty, type }); setInitial({ ...empty, type }); setLoading(false) }
    else load()
  }, [name, create, type])

  useEffect(() => {
    setHeaderAction(loading || !loaded ? null : editable
      ? { label: saving ? 'Saving…' : 'Save', disabled: saving, entry: true,
          title: create ? 'General Master / New' : 'General Master / Edit',
          onSelect: () => document.getElementById('general-master-form')?.requestSubmit() }
      : { label: 'Edit', title: 'General Master / ' + values.master_name,
          onSelect: () => navigate(`/general-masters/${encodeURIComponent(name)}/edit`) })
    return () => setHeaderAction(null)
  }, [editable, create, loading, loaded, saving, name, values.master_name, navigate, setHeaderAction])


  async function save(next) {
    if (savingRef.current) return
    savingRef.current = true
    setSaving(true)
    setError('')
    try {
      const heads = await generalMasterApi.heads()
      if (!heads.includes(next.type.trim()) && !(name && next.type.trim() === initial.type)) {
        throw new Error('Select an existing Master Head from the search results.')
      }
      await generalMasterApi.save(create ? null : name, next)
      guard.saved()
      setInitial(next)
      navigate('/general-masters' + typeQuery(type), { replace: true })
    } catch (failure) { setError(failure.message) }
    finally { savingRef.current = false; setSaving(false) }
  }

  return <div className="lx-record-content">
    <ErrorNotice error={error} retry={!create && !loaded ? load : undefined} />
    {loading ? <LoadingIndicator label="Loading general master…" /> : !loaded ? null :
      <fieldset disabled={saving}><EntryForm compact formId="general-master-form" title={create ? 'New general master' : 'Edit general master'}
        fields={fields} values={values} onValueChange={(key, value) => setValues(current => ({ ...current, [key]: value }))}
        renderField={(field, control) => field.id === 'type' ? (fixedType ? <input id={control.id} className="w-full rounded border bg-muted px-3 py-2" value={fixedType} readOnly /> : <GeneralMasterHead {...control} />) : null}
        onSubmit={save} /></fieldset>}
  </div>
}

export default function GeneralMasterRoutes({ setHeaderAction }) {
  const { pathname, search } = useLocation()
  const type = new URLSearchParams(search).get('type') || ''
  return <Routes>
    <Route index element={<GeneralMasterList key={type} type={type} setHeaderAction={setHeaderAction} />} />
    <Route path="new" element={<MasterEntryAccess key={pathname + search} doctype="LX General Master" base="/general-masters" mode="new"><GeneralMasterRecord type={type} create setHeaderAction={setHeaderAction} /></MasterEntryAccess>} />
    <Route path=":name/edit" element={<MasterEntryAccess key={pathname + search} doctype="LX General Master" base="/general-masters" mode="edit"><GeneralMasterRecord type={type} setHeaderAction={setHeaderAction} /></MasterEntryAccess>} />
    <Route path=":name" element={<MasterEntryAccess key={pathname + search} doctype="LX General Master" base="/general-masters" mode="legacy"></MasterEntryAccess>} />
  </Routes>
}
