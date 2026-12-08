import LoadingIndicator from './loading-indicator'
import { useEffect, useRef, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { Button } from '@codexsun/ui/components/button'
import { displayTime, formatNumber, useLiveResource } from './dashboard-live'
import { boardData, dashboardUrl, matchesScope } from './dashboard-data'
import { BoardCharts, DailyChart, MonitorProgress } from './production-charts'
import './production-dashboard.css'

export const dashboardRoutes = { Owner: 'owner', Manager: 'manager', Supervisor: 'supervisor', 'Line Monitor': 'line-monitor' }
const qty = formatNumber
const text = value => value ?? '—'

export function Metrics({ items }) {
  return <dl className="board-metrics">{items.map(([title, value, emphasis]) =>
    <div className={'metric' + (emphasis ? ' emphasis' : '')} key={title}><dt>{title}</dt><dd>{value ?? '—'}</dd></div>)}</dl>
}

export function Table({ title, columns, rows = [], empty }) {
  return <section className="board-panel"><h2>{title}</h2>
    {!rows.length ? <p className="board-caption">{empty}</p> : <div className="table-scroll">
      <table aria-label={title}><thead><tr>{columns.map(([label]) => <th scope="col" key={label}>{label}</th>)}</tr></thead>
        <tbody>{rows.map((row, i) => <tr key={row.id || i}>{columns.map(([label, key, format = text]) =>
          <td key={label}>{format(row[key])}</td>)}</tr>)}</tbody></table></div>}</section>
}

function Exceptions({ items }) {
  return <section className="board-panel"><h2>Exceptions</h2>{items.length ?
    <ul>{items.map((item, i) => <li className="board-note" key={i}>{item}</li>)}</ul> :
    <p className="board-caption">No exceptions reported.</p>}</section>
}

const orderColumns = [['Order No', 'order'], ['Order name', 'order_name'], ['Status', 'status'], ['Ordered', 'ordered', qty],
  ['Accepted output', 'output', qty], ['Remaining', 'remaining', qty]]
const lineColumns = [['Line', 'line'], ['Order No', 'order'], ['Shift', 'shift'], ['Target', 'target', qty],
  ['Accepted output', 'output', qty]]
const assignmentColumns = [['Line', 'line'], ['Order No', 'order'], ['Process', 'process'], ['Machine', 'machine'],
  ['Bundle No', 'bundle'], ['State', 'state']]

function PortfolioMetrics({ data, manager }) {
  const m = data.metrics
  return <Metrics items={[['Ordered pieces', qty(m.ordered)], ['Accepted output', qty(m.output), true],
    ['Remaining to complete', qty(m.remaining)], ...(manager ? [['Bundle inward', qty(m.inward)], ['WIP', qty(m.wip)]] : [])]} />
}

function Portfolio({ data, manager }) {
  return <>
    <PortfolioMetrics data={data} manager={manager} />
    <BoardCharts role={manager ? 'Manager' : 'Owner'} data={data} />
    <Table title="Order portfolio" columns={orderColumns} rows={data.orders} empty="No orders in the portfolio." />
    {manager ? <>
      <Table title="Line progress" columns={lineColumns} rows={data.lines} empty="No line plans recorded." />
      <Table title="Process durations" columns={[[ 'Order No', 'order'], ['Shift', 'shift'], ['Process', 'process'], ['Planned (min)', 'planned', qty], ['Manual actual (min)', 'actual', qty]]}
        rows={data.durations} empty="No process durations recorded." /></> : null}
    <Exceptions items={data.exceptions} />
    <p className="board-caption">{data.definitions}</p>
  </>
}

function Floor({ data, monitor }) {
  if (monitor) return <>
    {data.current.date && <p className="board-caption">{data.current.active ? 'Active plan' : 'Latest plan'} · {data.current.date}</p>}
    <Metrics items={[['Line target', qty(data.metrics.target)], ['Accepted output', qty(data.metrics.output), true]]} />
    <MonitorProgress metrics={data.metrics} />
    <Metrics items={[['Order No', data.current.order], ['Shift', data.current.shift], ['Last line update', displayTime(data.current.updated)]]} />
    <div className="chart-pair trend-pair"><DailyChart data={data} /><section className="board-panel"><h2>Process and machine status</h2>
      {data.assignments.length ? <ul>{data.assignments.map((row, i) => <li key={i} className="board-note">
        <strong>{row.machine}</strong> · {row.process || 'Unassigned process'} · {row.state || 'No activity reported'}
      </li>)}</ul> : <p className="board-caption">No assignments for the selected line.</p>}</section></div>
  </>
  return <>
    <Metrics items={[['Line target', qty(data.metrics.target)], ['Accepted output', qty(data.metrics.output), true],
      ['Open check-ins', qty(data.metrics.open)]]} />
    <BoardCharts role="Supervisor" data={data} />
    <Table title="Line assignments" columns={assignmentColumns} rows={data.assignments} empty="No assignments for this line." />
    <Table title="Open check-ins" columns={[[ 'Machine', 'machine'], ['Bundle No', 'bundle'], ['Check-in', 'kind'], ['Since', 'since', displayTime]]}
      rows={data.checkins} empty="No open check-ins." />
  </>
}

export function RefreshStatus({ live, staleOnly = false }) {
  const [now, setNow] = useState(Date.now)
  useEffect(() => { const timer = setInterval(() => setNow(Date.now()), 3000); return () => clearInterval(timer) }, [])
  if (staleOnly && now - live.refreshed <= 18000) return null
  return <p className="board-status">{now - live.refreshed > 18000 ? 'Stale · ' : ''}Refreshed {displayTime(live.refreshed)} · Refreshes every 12 seconds
    {' '}<Button variant="ghost" size="sm" onClick={live.refresh}>Refresh</Button></p>
}

export function ResourceNotice({ live, label }) {
  if (live.error) return <div className="board-note" role="alert">Refresh failed. {live.error} <Button variant="outline" onClick={live.refresh}>Retry</Button></div>
  return <LoadingIndicator label={`Loading ${label}…`} />
}

function LiveBoard({ role, line, overview, Reports, access }) {
  const live = useLiveResource(dashboardUrl(role, line))
  if (!live.data || live.error) return <ResourceNotice live={live} label="dashboard" />
  if (!matchesScope(live.data, role, line)) return <p role="alert" className="board-note">The response did not match the selected dashboard or line. <Button onClick={live.refresh}>Retry</Button></p>
  const data = boardData(live.data, role)
  return <>
    <RefreshStatus live={live} staleOnly={overview} />
    {overview ? <ProductionDetails data={data} role={role} line={line} /> :
      role === 'Owner' || role === 'Manager' ? <Portfolio data={data} manager={role === 'Manager'} /> :
      <Floor data={data} monitor={role === 'Line Monitor'} />}
    {Reports && <Reports role={role} access={access} line={line} />}
  </>
}

function OrderLink({ role, order, line }) {
  const params = new URLSearchParams({ order, report: line ? 'line-output' : 'order-progress' })
  if (line) params.set('line', line)
  return <Link to={'/dashboards/' + dashboardRoutes[role] + '?' + params + '#reports'}>{order}</Link>
}

function ProductionDetails({ data, role, line }) {
  const portfolio = role !== 'Supervisor'
  const metrics = data.metrics
  const items = portfolio ? [
    ['Ordered', qty(metrics.ordered)], ['Bundle inward', qty(metrics.inward)], ['Accepted output', qty(metrics.output), true],
    ['WIP', qty(metrics.wip)], ['Remaining', qty(metrics.remaining)],
  ] : [['Line target', qty(metrics.target)], ['Accepted output', qty(metrics.output), true], ['Open check-ins', qty(metrics.open)]]
  const activeOrders = data.orders.filter(order => order.status === 'In Production')
  const activeIds = new Set(activeOrders.map(order => order.order))
  const plans = data.lines.filter(plan => activeIds.has(plan.order))
  const assigned = [...data.assignments].sort((a,b) =>
    Number(Boolean(b.open_check_ins.length)) - Number(Boolean(a.open_check_ins.length)) ||
    (b.last_event || '').localeCompare(a.last_event || ''))
  return <><section className="board-panel production-details" aria-label="Production Details">
    <div className="details-heading"><h2>Production Details</h2><span>Last updated {displayTime(data.current.updated)}</span></div>
    <Metrics items={items} />
    </section><BoardCharts role={role} data={data} overview /><section className="board-panel production-details" aria-label="Production activity">
    {role === 'Owner' && <><h3>Orders in production</h3>
      {activeOrders.length ? <ul>{activeOrders.slice(0,3).map(order => <li key={order.name}>
        <OrderLink role={role} order={order.order} /> · {order.order_name} · {qty(order.remaining)} remaining
      </li>)}</ul> : <p>No orders in production.</p>}</>}
    {role === 'Manager' && <><h3>Line plans for orders in production</h3>
      {plans.length ? <ul>{plans.slice(0,3).map(plan => <li key={plan.name}>
        <OrderLink role={role} order={plan.order} line={plan.lineId} /> · {plan.line} · {plan.date}{plan.shift && ' · ' + plan.shift}
        {plan.steps.length > 0 && <span className="details-secondary">Planned processes · {plan.steps.map(step => step.process).filter(Boolean).join(' → ')}</span>}
      </li>)}</ul> : <p>No line plans for orders in production.</p>}</>}
    {!portfolio && <><h3>Line assignments</h3>
      {assigned.length ? <ul>{assigned.slice(0,3).map(row => <li key={JSON.stringify([row.planning,row.machine_id,row.process])}>
        <OrderLink role={role} order={row.order} line={line} /> · {row.process || 'No process assigned'} · {row.machine}
        <span className="details-secondary">{row.state}{row.bundle && ' · Bundle ' + row.bundle}{row.last_event && ' · ' + displayTime(row.last_event)}</span>
      </li>)}</ul> : <p>No assignments recorded for this line.</p>}</>}
    <p className="board-caption">{portfolio ? qty(data.orders.length) + ' orders in portfolio' : qty(data.lines.length) + ' line plans'}
      {' · '}<Link to={'/dashboards/' + dashboardRoutes[role]}>View full dashboard</Link></p>
  </section></>
}

export function Dashboard({ role, access, standalone, signOut, overview = false, welcomeName, Reports }) {
  const monitor = role === 'Line Monitor' && !overview
  const scoped = role === 'Line Monitor' || role === 'Supervisor'
  const lines = access.lines[role] || []
  const [search, setSearch] = useSearchParams()
  const selected = search.get('line')
  const lineDenied = scoped && selected && !lines.some(item => item.value === selected)
  const line = scoped ? selected || lines[0]?.value : undefined
  function selectLine(value) {
    const params = new URLSearchParams(search)
    params.set('line', value)
    params.delete('order')
    setSearch(params)
  }
  const board = useRef(null)
  const [full, setFull] = useState(false)
  const [error, setError] = useState('')
  useEffect(() => {
    const changed = () => setFull(Boolean(document.fullscreenElement))
    document.addEventListener('fullscreenchange', changed)
    return () => document.removeEventListener('fullscreenchange', changed)
  }, [])
  async function toggleFull() {
    try {
      setError('')
      if (document.fullscreenElement) await document.exitFullscreen()
      else await board.current.requestFullscreen()
    } catch { setError('Full screen is unavailable in this browser window.') }
  }
  return <main ref={board} className={'lx-board' + (monitor ? ' monitor' : '')}>
    <header><h1>{overview ? 'Welcome, ' + welcomeName : monitor ? ['Line Monitor', lines.find(item => item.value === line)?.label].filter(Boolean).join(' · ') : role + ' dashboard'}</h1><div className="board-tools">
      {!overview && scoped && lines.length > 0 && <label>Line <select value={line} onChange={event => selectLine(event.target.value)}>
        {lines.map(item => <option key={item.value} value={item.value}>{item.label}</option>)}</select></label>}
      {Reports && <a href="#reports" onClick={event => { event.preventDefault(); board.current?.querySelector('#reports')?.focus() }}>Reports</a>}
      {monitor && <Button variant="outline" onClick={toggleFull}>{full ? 'Exit full screen' : 'Full screen'}</Button>}
      {standalone && access.reportView && <Link to="/">Overview</Link>}
      {standalone && access.roles.length > 1 && <Link to="/dashboards">Dashboards</Link>}
      {standalone && access.workspace && <Link to="/products">Workspace</Link>}
      {standalone && <Button variant="ghost" onClick={signOut}>Sign out</Button>}
    </div></header>
    {error && <p role="alert">{error}</p>}
    {lineDenied ? <p className="board-note" role="alert">Line access denied. {overview ? <Button onClick={() => selectLine(lines[0]?.value || '')}>Use assigned line</Button> : 'Select an assigned line.'}</p> : scoped && !line ? <p className="board-note">No line assigned to this account.</p> :
      <LiveBoard key={JSON.stringify([access.user, role, line])} role={role} line={line} overview={overview} Reports={Reports} access={access} />}
  </main>
}
