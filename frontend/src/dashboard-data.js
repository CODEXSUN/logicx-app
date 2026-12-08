const endpoint = '/api/method/logicx_app.dashboard.'
const views = { Owner: 'owner', Manager: 'manager', Supervisor: 'supervisor', 'Line Monitor': 'monitor' }
export const accessUrl = endpoint + 'get_access'
export function dashboardUrl(role, line) {
  const params = new URLSearchParams({ view: views[role] })
  if (line) params.set('line', line)
  return endpoint + 'get_dashboard?' + params
}

export function parseAccess(payload) {
  const roles = Object.keys(views).filter(role => payload.views.includes(views[role]))
  const lines = Object.fromEntries(roles.map(role => [role, (payload.lines[views[role]] || []).map(row => ({
    value: row.name, label: row.label,
  }))]))
  const reportView = ['owner', 'manager', 'supervisor'].find(view => payload.views.includes(view))
  const reports = !reportView ? [] : reportView === 'supervisor' ? ['line_output'] : ['variant', 'order_progress', 'line_output']
  return { roles, lines, user: payload.user, reports, reportView }
}

const reasons = {
  inward_exceeds_order: 'Bundle inward exceeds the ordered quantity',
  completed_order_has_balance: 'Completed order has a remaining balance',
  actual_exceeds_plan: 'Manual actual duration exceeds plan',
  unassigned_activity: 'Production activity has no line plan',
}

export function boardData(snapshot, role) {
  const names = new Map(snapshot.lines.map(row => [row.name, row.label]))
  const inScope = row => !snapshot.selected_line || row.line === snapshot.selected_line
  const plans = snapshot.plans.filter(inScope).map(row => ({ ...row, order: row.ocr, lineId: row.line, line: names.get(row.line) || row.line }))
  const current = plans[0]
  const stations = snapshot.stations.filter(row => inScope(row) && (role !== 'Line Monitor' || row.planning === current?.name))
  const checks = stations.flatMap(station => station.open_check_ins.flatMap(check =>
    [['User', check.user_since], ['Bundle', check.bundle_since]].filter(([, since]) => since).map(([kind, since]) =>
      ({ machine: station.machine, bundle: check.bundle, kind, since }))))
  const assignments = stations.map(row => ({
    ...row, line: names.get(row.line) || row.line, order: row.ocr,
    bundle: [...new Set(row.open_check_ins.map(check => check.bundle).filter(Boolean))].join(', ') || row.bundle || null,
  }))
  const hasTarget = plans.some(plan => plan.target != null)
  const floorMetrics = role === 'Line Monitor' ? { target: current?.target, output: current?.output } : {
    target: hasTarget && plans.every(plan => plan.target != null) ? plans.reduce((sum, p) => sum + p.target, 0) : null,
    output: plans.reduce((sum, p) => sum + p.output, 0),
  }
  const seenSteps = new Set()
  const durations = plans.flatMap(plan => plan.steps.filter(step => {
    if (!step.step_id) return true
    if (seenSteps.has(step.step_id)) return false
    seenSteps.add(step.step_id)
    return true
  }).map(step => ({
    order: plan.ocr, shift: plan.shift, process: step.process,
    planned: step.planned_seconds == null ? null : step.planned_seconds / 60,
    actual: step.actual_seconds == null ? null : step.actual_seconds / 60,
  })))
  return {
    metrics: role === 'Owner' || role === 'Manager' ? snapshot.totals : { ...floorMetrics, open: checks.length },
    current: { order: current?.order, shift: current?.shift, date: current?.date,
      active: stations.some(row => row.open_check_ins.length), updated: snapshot.last_update },
    orders: snapshot.orders.map(row => ({ ...row, order: row.ocr })),
    lines: plans, trend: snapshot.trend, period: snapshot.output_period, assignments, checkins: checks, durations,
    exceptions: snapshot.exceptions.map(item => [reasons[item.kind] || item.kind, item.reference, item.process].filter(Boolean).join(' · ')),
    definitions: 'Ordered = order detail quantities. Inward = received bundle quantities. Accepted output counts each fully accepted bundle once. WIP = inward less accepted output. Remaining = ordered pieces still to complete. Durations and check-ins are entered manually.',
  }
}

export function matchesScope(snapshot, role, line) {
  return snapshot.view === views[role] && (!line || snapshot.selected_line === line)
}
