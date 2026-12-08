import { Bar, BarChart, CartesianGrid, XAxis, YAxis } from 'recharts'
import { ChartContainer, ChartLegend, ChartLegendContent, ChartTooltip, ChartTooltipContent } from '@codexsun/ui/components/chart'

const tokens = { output: 'accepted', ordered: 'ordered', target: 'goal', planned: 'goal', actual: 'duration', count: 'stations' }
const numbers = new Intl.NumberFormat('en-IN', { maximumFractionDigits: 20 })
const brief = new Intl.NumberFormat('en-IN', { notation: 'compact', maximumFractionDigits: 1 })

export default function ComparisonChart({ rows, series, max, unit }) {
  const config = Object.fromEntries(series.map(([key, label]) => [key, { label, color: 'var(--lx-plot-' + tokens[key] + ')' }]))
  const scalar = unit.startsWith('Minutes') ? 'min' : unit.startsWith('Pieces') ? 'pieces' : 'assignments'
  return <>
    <ChartContainer config={config} className="lx-comparison-canvas" style={{height: 65 + rows.length * (series.length > 1 ? 44 : 35)}}>
      <BarChart accessibilityLayer data={rows} layout="vertical" barGap={3} margin={{top: 8, left: 0, right: 12, bottom: 4}}>
        <CartesianGrid horizontal={false} stroke="var(--lx-plot-grid)" strokeDasharray="3 4" />
        <XAxis type="number" domain={[0, max || 'auto']} tickFormatter={value => brief.format(value)}
          allowDecimals={scalar === 'min'} tickCount={4} tickLine={false} axisLine={false} />
        <YAxis type="category" dataKey="label" width={116} interval={0} tickLine={false} axisLine={false}
          tickFormatter={label => String(label ?? '').length > 17 ? label.slice(0, 9) + '…' + label.slice(-6) : label} />
        <ChartTooltip filterNull={false} cursor={{fill:'var(--lx-plot-hover)'}} content={<ChartTooltipContent className="lx-plot-tooltip"
          labelFormatter={(_, payload) => payload[0]?.payload.label}
          formatter={(value, key) => <>{config.ordered && <i aria-hidden="true" className="h-2 w-2 shrink-0 self-center rounded-[2px]" style={{ backgroundColor: config[key]?.color }} />}<span>{config[key]?.label}</span><strong>{value == null || value === '' ? 'Unrecorded' : numbers.format(value) + ' ' + scalar}</strong></>} />} />
        <ChartLegend content={<ChartLegendContent className="lx-plot-legend" />} />
        {series.map(([key]) => <Bar key={key} dataKey={key} fill={'var(--color-' + key + ')'} radius={[0,4,4,0]} maxBarSize={12} isAnimationActive={false} />)}
      </BarChart>
    </ChartContainer>
    <details className="chart-values"><summary>Exact values</summary><div className="table-scroll"><table>
      <thead><tr><th scope="col">Record</th>{series.map(([key,label]) => <th scope="col" key={key}>{label} ({scalar})</th>)}</tr></thead>
      <tbody>{rows.map((row,i) => <tr key={i}><th scope="row">{row.label}</th>{series.map(([key]) =>
        <td key={key}>{row[key] == null || row[key] === '' ? 'Unrecorded' : numbers.format(row[key])}</td>)}</tr>)}</tbody>
    </table></div></details>
  </>
}
