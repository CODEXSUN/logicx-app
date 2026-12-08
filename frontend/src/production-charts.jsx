import LoadingIndicator from './loading-indicator'
import { lazy, Suspense, useId, useState } from 'react'
import { Button } from '@codexsun/ui/components/button'
import { formatNumber as fmt } from './dashboard-live'

const ComparisonChart = lazy(() => import('./comparison-chart'))
const Trend = lazy(() => import('./accepted-output-trend'))
const ordered = ['ordered', 'Ordered'], target = ['target', 'Target'], accepted = ['output', 'Accepted']
const present = value => value != null && value !== '' && Number.isFinite(Number(value))

function Bars({ title, unit, rows, series, empty, page }) {
  const id = useId()
  const [expanded, setExpanded] = useState(false)
  const visible = expanded ? rows : rows.slice(0, 6)
  const max = rows.reduce((highest, row) => Math.max(highest, ...series.map(([key]) => Number(row[key]) || 0)), 0)
  return <figure className="board-panel lx-chart" aria-labelledby={id}>
    <figcaption><h2 id={id}>{title}</h2>
      <p className="board-caption">{unit}{page ? ' · current report page' : ''}
        {rows.length > visible.length && ' · first ' + visible.length + ' of ' + fmt(rows.length) + ' rows'}</p></figcaption>
    {visible.length ? <>
      {!page ? <Suspense fallback={<LoadingIndicator label="Loading comparison chart…" />}>
        <ComparisonChart rows={visible} series={series} max={max} unit={unit} />
      </Suspense> : <><div className="chart-legend">{series.map(([key, label]) => <span key={key}><i data-series={key} />{label}</span>)}</div>
      <ol className="comparison-bars">{visible.map((row, index) => <li key={index}>
        <span className="comparison-label">{row.label}</span>
        {series.map(([key,label]) => <div className="comparison-series" key={key}>
          <span className="sr-only">{label} </span><div className="comparison-track" aria-hidden="true">
            {present(row[key]) && <i data-series={key} style={{ width: (max ? Math.max(0,Number(row[key])) / max * 100 : 0) + '%' }} />}
          </div><span>{present(row[key]) ? fmt(row[key]) : 'Unrecorded'}</span></div>)}
      </li>)}</ol></>}
      {rows.length > 6 && <Button variant="ghost" size="sm" aria-expanded={expanded} onClick={() => setExpanded(!expanded)}>
        {expanded ? 'Show fewer rows' : 'Show all ' + fmt(rows.length) + ' rows'}
      </Button>}</> : <p className="chart-empty">{empty}</p>}
  </figure>
}

export function DailyChart({ data }) {
  return <Suspense fallback={<LoadingIndicator label="Loading output chart…" />}><Trend rows={data.trend} period={data.period} /></Suspense>
}

function LineProgress({ rows }) {
  return <Bars title="Output against line target" unit="Pieces per line plan" rows={rows.map(row => ({ ...row,
    label: [row.line, row.ocr, row.shift, row.date].filter(Boolean).join(' · '),
  }))} series={[target,accepted]} empty="No line plans recorded." />
}

export function BoardCharts({ role, data, overview }) {
  const orderBars = <Bars title="Order progress" unit="Pieces per order" rows={data.orders.map(row => ({ ...row,label:row.ocr }))}
    series={[ordered,accepted]} empty="No orders recorded." />
  const charts = <div className="chart-pair trend-pair"><DailyChart data={data} />
    {role === 'Owner' ? orderBars : <LineProgress rows={data.lines} />}</div>
  if (overview || role === 'Owner') return charts
  if (role === 'Manager') return <>{charts}<Bars title="Process durations" unit="Minutes per plan step"
    rows={data.durations.map(row => ({ ...row,label:[row.process,row.order,row.shift].filter(Boolean).join(' · ') }))}
    series={[[ 'planned','Planned'],['actual','Manual actual']]} empty="No process durations recorded." /></>
  const states = new Map()
  for (const row of data.assignments) states.set(row.state, (states.get(row.state) || 0) + 1)
  return <>{charts}
    <Bars title="Assignment states" unit="Machine and process assignments" series={[[ 'count','Assignments']]}
      rows={[...states].map(([label,count]) => ({ label,count }))} empty="No assignments recorded." />
  </>
}

export function ReportChart({ id, rows }) {
  const line = id === 'line_output', variant = id === 'variant'
  const chartRows = rows.map(row => ({ ...row,label: (line ? [row.line_label,row.ocr,row.shift,row.planning_date] :
    variant ? [row.variant_label,row.style_no,row.colour_label,row.size_label,row.ocr] : [row.ocr,row.order_name]).filter(Boolean).join(' · ') }))
  return <Bars page title={line ? 'Output against line target' : variant ? 'Quantities by order variant' : 'Order progress by quantity'}
    unit="Pieces" rows={chartRows} series={line ? [target,accepted] : variant ? [ordered,['inward','Inward'],accepted] : [ordered,accepted]}
    empty="No matching rows to chart." />
}

export function MonitorProgress({ metrics }) {
  const { target: goal, output } = metrics
  if (!present(goal) || goal <= 0 || !present(output)) return null
  const percent = output / goal * 100
  return <div className="monitor-progress"><span>{fmt(percent)}% of line target accepted</span>
    <progress aria-label="Accepted output towards line target" max={goal} value={Math.min(goal, output)} /></div>
}
