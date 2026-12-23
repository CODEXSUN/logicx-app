import LoadingIndicator from './loading-indicator'
import { PencilIcon } from 'lucide-react'
import { useEntryGuard } from './entry-guard'
import { useEffect, useRef, useState } from 'react'
import { Route, Routes, useNavigate, useLocation, useParams } from 'react-router-dom'
import EntryForm from './entry-form'
import { createDataTableColumnHelper, DataTableBlock, DataTableRowActions } from '@codexsun/ui/blocks/table'
import { Button } from '@codexsun/ui/components/button'
import { MasterEntryAccess, useMasterPermission } from './master-access'
import { lineMasterApi } from './api'

const fields = [
  { id: 'line_no', label: 'Line No', required: true },
  { id: 'line_name', label: 'Line Name', required: true },
  { id: 'description', label: 'Description', type: 'textarea' },
]
const empty = Object.fromEntries(fields.map(field => [field.id, '']))

function ErrorNotice({ error, retry }) {
  return error ? <div role="alert" className="m-4 rounded-md border border-destructive/40 p-3 text-sm text-destructive">
    <p>{error}</p>{retry && <Button onClick={retry} variant="outline">Retry</Button>}
  </div> : null
}

function LineMasterList({ setHeaderAction }) {
  const navigate = useNavigate()
  const write = useMasterPermission('LX Line Master', 'write')
  const create = useMasterPermission('LX Line Master', 'create')
  const [records, setRecords] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')

  async function load() {
    setLoading(true)
    setError('')
    try { setRecords(await lineMasterApi.list()) }
    catch (failure) { setError(failure.message) }
    finally { setLoading(false) }
  }

  useEffect(() => { load() }, [])
  useEffect(() => {
    setHeaderAction(create.allowed ? { label: 'New line master', onSelect: () => navigate('/line-masters/new') } : null)
    return () => setHeaderAction(null)
  }, [navigate, setHeaderAction, create.allowed])

  const helper = createDataTableColumnHelper()
  const open = record => navigate(`/line-masters/${encodeURIComponent(record.name)}/edit`)
  const columns = fields.map(({ id, label }) => helper.accessor(id, {
    header: label,
    cell: ({ row, getValue }) => <div data-field-label={label}>{id === 'line_no' && write.allowed
      ? <button className="text-left font-medium underline-offset-4 hover:underline" onClick={() => open(row.original)}>{getValue()}</button>
      : getValue() || '—'}</div>,
  }))
  if (write.allowed) columns.push(helper.display({ id: 'actions', header: 'Actions', cell: ({ row }) =>
    <DataTableRowActions label={`Actions for ${row.original.name}`} actions={[
      { id: 'edit', icon: <PencilIcon className="size-4" aria-hidden="true" />, label: 'Edit', onSelect: () => open(row.original) },
    ]} />,
  }))

  return <div className="lx-record-content logicx-master-list logicx-line-list">
    <ErrorNotice error={error || write.error || create.error} retry={error ? load : write.error ? write.retry : create.retry} />
    {loading ? <LoadingIndicator label="Loading line masters…" /> :
      <DataTableBlock onRowClick={write.allowed ? open : undefined} columns={columns} data={records} getRowId={record => record.name}
        getSearchText={record => [record.name, ...fields.map(field => record[field.id])].join(' ')}
        itemLabel="line masters" pageWidth="full"
        fixedListPages
        emptyMessage="No line masters found." />}
  </div>
}

function LineMasterRecord({ create = false, setHeaderAction }) {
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


  async function load() {
    setLoading(true)
    setError('')
    try {
      const record = await lineMasterApi.get(name)
      const next = Object.fromEntries(Object.keys(empty).map(key => [key, String(record[key] ?? empty[key])]))
      setValues(next)
      setInitial(next)
      setLoaded(true)
    } catch (failure) { setLoaded(false); setError(failure.message) }
    finally { setLoading(false) }
  }

  useEffect(() => {
    if (create) { setValues(empty); setInitial(empty); setLoading(false) }
    else load()
  }, [name, create])


  useEffect(() => {
    setHeaderAction(loading || !loaded ? null : { label: saving ? 'Saving…' : 'Save', disabled: saving, entry: true,
          title: create ? 'Line Master / New' : 'Line Master / Edit',
          onSelect: () => document.getElementById('line-master-form')?.requestSubmit() })
    return () => setHeaderAction(null)
  }, [create, loading, loaded, saving, setHeaderAction])


  async function save(next) {
    if (savingRef.current) return
    savingRef.current = true
    setSaving(true)
    setError('')
    try {
      await lineMasterApi.save(create ? null : name, next)
      guard.saved()
      setInitial(next)
      navigate('/line-masters', { replace: true })
    } catch (failure) { setError(failure.message) }
    finally { savingRef.current = false; setSaving(false) }
  }

  return <div className="lx-record-content">
    <ErrorNotice error={error} retry={!create && !loaded ? load : undefined} />
    {loading ? <LoadingIndicator label="Loading line master…" /> : !loaded ? null :
      <fieldset disabled={saving}><EntryForm formId="line-master-form" title={create ? 'New line master' : 'Edit line master'}
        description={create ? 'Serial No is assigned automatically when saved.' : `Serial No: ${name}`} fields={fields} values={values} onValueChange={(key, value) => setValues(current => ({ ...current, [key]: value }))}
        onSubmit={save} /></fieldset>}
  </div>
}

export default function LineMasterRoutes({ setHeaderAction }) {
  const { pathname } = useLocation()
  return <Routes>
    <Route index element={<LineMasterList setHeaderAction={setHeaderAction} />} />
    <Route path="new" element={<MasterEntryAccess key={pathname} doctype="LX Line Master" base="/line-masters" mode="new"><LineMasterRecord create setHeaderAction={setHeaderAction} /></MasterEntryAccess>} />
    <Route path=":name/edit" element={<MasterEntryAccess key={pathname} doctype="LX Line Master" base="/line-masters" mode="edit"><LineMasterRecord setHeaderAction={setHeaderAction} /></MasterEntryAccess>} />
    <Route path=":name" element={<MasterEntryAccess key={pathname} doctype="LX Line Master" base="/line-masters" mode="legacy"></MasterEntryAccess>} />
  </Routes>
}
