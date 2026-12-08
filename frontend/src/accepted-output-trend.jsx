import { useId } from 'react'
import { Area, AreaChart, CartesianGrid, XAxis, YAxis } from 'recharts'
import { ChartContainer, ChartTooltip, ChartTooltipContent } from '@codexsun/ui/components/chart'
import { formatNumber } from './dashboard-live'

const dateLabel = new Intl.DateTimeFormat('en-IN', { timeZone: 'UTC', day: 'numeric', month: 'short' })
const config = { output: { label: 'Accepted output', color: 'var(--lx-plot-accepted)' } }

export default function AcceptedOutputTrend({ rows, period }) {
  const title = useId()
  const gradient = 'accepted-' + title.replace(/:/g, '')
  const points = rows.map(row => ({ ...row, day: Date.parse(row.date + 'T00:00:00Z') }))
  const total = points.reduce((sum, row) => sum + Number(row.output), 0)
  const domain = points.length === 1 ? [points[0].day - 43200000, points[0].day + 43200000] : ['dataMin', 'dataMax']
  return <figure className="board-panel lx-chart" aria-labelledby={title}>
    <figcaption><h2 id={title}>Daily accepted output</h2>
      <p className="board-caption">Pieces by acceptance date · IST</p></figcaption>
    {!points.length ? <p className="chart-empty">No accepted output recorded.</p> : <>
      <p className="chart-summary">{formatNumber(total)} pieces across {formatNumber(points.length)} recorded {points.length === 1 ? 'date' : 'dates'}</p>
      {period?.previous && period.delta_output != null && <p className="board-caption">
        {period.current.date} · {period.delta_output > 0 ? '+' : ''}{formatNumber(period.delta_output)} pieces versus {period.previous.date}
      </p>}
      <ChartContainer config={config} className="lx-trend-canvas">
        <AreaChart accessibilityLayer data={points} margin={{ top: 12, right: 16, bottom: 2, left: 0 }}>
          <defs><linearGradient id={gradient} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="var(--color-output)" stopOpacity={0.27} />
            <stop offset="100%" stopColor="var(--color-output)" stopOpacity={0.02} />
          </linearGradient></defs>
          <CartesianGrid stroke="var(--lx-plot-grid)" vertical={false} strokeDasharray="3 4" />
          <XAxis dataKey="day" type="number" domain={domain} ticks={points.map(row => row.day)}
            tickFormatter={day => dateLabel.format(day)} minTickGap={32} tickLine={false} axisLine={false} />
          <YAxis domain={[0,'auto']} allowDecimals={false} width={62} tickCount={5}
            tickFormatter={formatNumber} tickLine={false} axisLine={false} />
          <ChartTooltip cursor={{stroke:'var(--lx-plot-grid)'}} content={<ChartTooltipContent className="lx-plot-tooltip"
            labelFormatter={(_, payload) => payload[0]?.payload.date}
            formatter={value => <><span>Accepted output</span><strong>{formatNumber(value)} pieces</strong></>} />} />
          <Area dataKey="output" type="linear" isAnimationActive={false} stroke="var(--color-output)" strokeWidth={3}
            fill={'url(#' + gradient + ')'} fillOpacity={1}
            dot={{ r: 3.5, strokeWidth: 2, stroke: 'var(--card)', fill: 'var(--color-output)' }}
            activeDot={{ r: 5, stroke: 'var(--card)', strokeWidth: 2 }} />
        </AreaChart>
      </ChartContainer>
      <details className="chart-values"><summary>Daily values</summary>
        <dl>{points.map(row => <div key={row.date}><dt>{row.date}</dt><dd>{formatNumber(row.output)} pieces</dd></div>)}</dl>
      </details></>}
  </figure>
}
