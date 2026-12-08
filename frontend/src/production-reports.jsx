import { useEffect, useRef, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { Button } from '@codexsun/ui/components/button'
import { Input } from '@codexsun/ui/components/input'
import { formatNumber, useLiveResource } from './dashboard-live'
import { Metrics, RefreshStatus, ResourceNotice, Table } from './production-dashboard'
import { ReportChart } from './production-charts'

const ordered = ['Ordered', 'ordered', formatNumber]
const inward = ['Bundle inward', 'inward', formatNumber]
const accepted = ['Accepted output', 'output', formatNumber]
const remaining = ['Remaining', 'remaining', formatNumber]
const wip = ['WIP', 'wip', formatNumber]
const ocr = ['Order No', 'ocr']
const orderFilter = ['Order No or ID', 'order']
const variant = ['Variant', 'variant']
const style = ['Style No', 'style_no']
const colour = ['Colour', 'colour']
const size = ['Size', 'size']
const status = ['Order status', 'status']
export const reports = [
  { id: 'variant', path: 'variant', label: 'Variant Report',
    columns: [ocr, style, ['Colour','colour_label'], ['Size','size_label'], ['Variant','variant_label'], ordered, inward, accepted, wip, remaining],
    filters: [orderFilter, style, colour, size, variant, ['Variant state','variant_state']], metrics: [ordered, inward, accepted, wip] },
  { id: 'order_progress', path: 'order-progress', label: 'Order Progress',
    columns: [ocr, ['Order name', 'order_name'], status, ordered, inward, accepted, wip, remaining],
    filters: [orderFilter, status], metrics: [ordered, inward, accepted, remaining] },
  { id: 'line_output', path: 'line-output', label: 'Line Output',
    columns: [['Line', 'line_label'], ocr, ['Date','planning_date'], ['Shift','shift'],
      ['Plans','plans',formatNumber], ['Target', 'target', formatNumber], accepted],
    filters: [orderFilter, ['Shift','shift']], metrics: [['Line plans', 'plans'], accepted] },
]

function ReportResult({ url, report, view, page, setPage }) {
  const live = useLiveResource(url)
  if (live.error || !live.data) return <ResourceNotice live={live} label="report" />
  const result = live.data
  if (result.report !== report.id || result.view !== view || Number(result.page) !== page || !Array.isArray(result.rows)) {
    return <div role="alert" className="board-note">The response did not match this report. <Button onClick={live.refresh}>Retry</Button></div>
  }
  const rows = report.id === 'variant' ? result.rows.map(row => ({ ...row,
    remaining: row.variant_state === 'unmapped' ? null : Math.max(0, row.ordered - row.output),
  })) : result.rows
  return <>
    <RefreshStatus live={live} />
    <Metrics items={report.metrics.map(([label, key]) => [label, formatNumber(result.totals[key]), key === 'output'])} />
    <ReportChart id={report.id} rows={rows} />
    <Table title="Results" columns={report.columns} rows={rows} empty="No records match these filters." />
    {(result.total_rows > result.page_size || page > 1) && <nav aria-label="Report pages" className="board-tools mt-3">
      <Button variant="outline" disabled={page <= 1} onClick={() => setPage(page - 1)}>Previous</Button>
      <span>Page {formatNumber(page)} · {formatNumber(result.total_rows)} rows</span>
      <Button variant="outline" disabled={page * result.page_size >= result.total_rows} onClick={() => setPage(page + 1)}>Next</Button>
    </nav>}
  </>
}

const embeddedReports = {
  Owner: ['order_progress', 'variant'],
  Manager: ['order_progress', 'variant', 'line_output'],
  Supervisor: ['line_output'],
}

export const reportsForRole = role => embeddedReports[role] || []

export function DashboardReports({ role, access, line }) {
  const [search, setSearch] = useSearchParams()
  const section = useRef(null)
  const allowed = reportsForRole(role).filter(id => access.reports.includes(id))
  const selected = reports.find(item => allowed.includes(item.id) && item.path === search.get('report'))
  useEffect(() => {
    if (selected && window.location.hash === '#reports') section.current?.scrollIntoView()
  }, [selected])
  if (!allowed.length) return null
  return <section id="reports" tabIndex={-1} ref={section} aria-label="Dashboard reports" className="board-panel embedded-reports">
    <h2>Reports</h2><div className="board-tools" aria-label="Available reports">
      {allowed.map(id => {
        const item = reports.find(entry => entry.id === id)
        return <Button key={id} variant={selected === item ? 'default' : 'outline'}
          aria-pressed={selected === item} onClick={() => setSearch({ report: item.path, ...(line ? { line } : {}) })}>{item.label}</Button>
      })}
    </div>
    {selected && <ProductionReport key={access.user + role + selected.id + search.toString() + (line || '')}
      report={selected} access={access} view={role.toLowerCase()} scopedLine={role === 'Supervisor' ? line : null} embedded />}
  </section>
}

export function ProductionReport({ report, access, view = access.reportView, scopedLine, embedded }) {
  const [search] = useSearchParams()
  const [filters, setFilters] = useState(() => {
    const initial = Object.fromEntries(report.filters.map(([,key]) => [key, search.get(key)]).filter(([,value]) => value))
    if (report.id === 'line_output' && search.get('line')) initial.line = search.get('line')
    return initial
  })
  const [draft, setDraft] = useState(filters)
  const [page, setPage] = useState(1)
  const lines = view === 'supervisor' ? access.lines.Supervisor || [] : []
  const params = new URLSearchParams({ report: report.id, view, page: String(page), page_size: '50', ...filters, ...(scopedLine ? { line: scopedLine } : {}) })
  const url = '/api/method/logicx_app.reports.get_report?' + params
  function change(key, value) { setDraft(current => ({ ...current, [key]: value })) }
  function apply(event) {
    event.preventDefault()
    setPage(1)
    setFilters(Object.fromEntries(Object.entries(draft).map(([k,v]) => [k,v.trim()]).filter(([,v]) => v)))
  }
  const Container = embedded ? 'section' : 'main'
  return <Container className={embedded ? 'report-detail' : 'lx-board'} aria-label={report.label}>
    {embedded ? <h3>{report.label}</h3> : <header><h1>{report.label}</h1></header>}
    <form className="report-filters" aria-label="Report filters" onSubmit={apply}>
      {report.id === 'line_output' && <label>Line
        {lines.length ? <select disabled={Boolean(scopedLine)} value={scopedLine || draft.line || ''} onChange={event => change('line', event.target.value)}>
          <option value="">All permitted lines</option>{lines.map(item => <option key={item.value} value={item.value}>{item.label}</option>)}
        </select> : <Input value={draft.line || ''} placeholder="Line ID" onChange={event => change('line', event.target.value)} />}
      </label>}
      {report.filters.map(([label, key]) => <label key={key}>{label}
        {key === 'status' ? <select value={draft.status || ''} onChange={event => change(key, event.target.value)}>
          <option value="">All statuses</option>{['Draft', 'In Production', 'Completed', 'Cancelled'].map(value => <option key={value}>{value}</option>)}
        </select> : key === 'variant_state' ? <select value={draft[key] || ''} onChange={event => {
          const value = event.target.value
          setDraft(current => ({ ...current, variant_state: value, variant: ['unmapped','unlabelled'].includes(value) ? '' : current.variant || '' }))
        }}>
          <option value="">All states</option>{['labelled','unlabelled','unmapped'].map(value =>
            <option key={value}>{value}</option>)}</select> :
          <Input disabled={key === 'variant' && ['unmapped','unlabelled'].includes(draft.variant_state)}
            value={draft[key] || ''} onChange={event => change(key, event.target.value)} />}</label>)}
      <Button type="submit">Apply filters</Button>
      <Button type="button" variant="outline" onClick={() => { setDraft({}); setFilters({}); setPage(1) }}>Clear</Button>
    </form>
    <ReportResult key={url} url={url} report={report} view={view} page={page} setPage={setPage} />
  </Container>
}
