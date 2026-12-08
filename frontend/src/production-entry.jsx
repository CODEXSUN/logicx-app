import { useEffect, useMemo, useState } from 'react'
import { fetchOptions, relatedRecord } from './production-workflows'

export function useReferences(master, includeChildren, activeOnly = false) {
  const sources = useMemo(() => {
    const fields = master.fields.flatMap(f => f.fields ? (includeChildren ? f.fields : []) : [f])
    return [...new Set(fields.map(f => f.source).filter(Boolean))]
  }, [master, includeChildren])
  const [options, setOptions] = useState({})
  const [error, setError] = useState('')
  const [attempt, setAttempt] = useState(0)
  useEffect(() => {
    if (!sources.length) return
    let current = true
    setOptions({})
    setError('')
    Promise.all(sources.map(async source => [source, await fetchOptions(source, activeOnly)]))
      .then(entries => { if (current) setOptions(Object.fromEntries(entries)) })
      .catch(failure => { if (current) setError(failure.message) })
    return () => { current = false }
  }, [sources, attempt, activeOnly])
  return { options, error, retry: () => setAttempt(value => value + 1) }
}

export function useParentDocument(source, name) {
  const [result, setResult] = useState({})
  const [attempt, setAttempt] = useState(0)
  useEffect(() => {
    if (!name) return
    let current = true
    setResult({})
    relatedRecord(source, name).then(doc => { if (current) setResult({ name, doc }) })
      .catch(failure => { if (current) setResult({ name, error: failure.message }) })
    return () => { current = false }
  }, [source, name, attempt])
  return { ...(result.name === name ? result : {}), retry: () => setAttempt(v => v + 1) }
}

export function lookupLabel(options, field, value) {
  return options[field.source]?.find(option => option.value === value)?.label || value
}

export function detailOptions(orderDoc, options) {
  return (orderDoc?.items || []).map((row, index) => ({
    value: row.name, record: row,
    label: ['Row ' + (index + 1), lookupLabel(options, { source: 'sizes' }, row.size),
      lookupLabel(options, { source: 'colours' }, row.colour), row.variant,
      row.style_no?.trim() || orderDoc.style_no?.trim(), 'Qty ' + row.qty].filter(Boolean).join(' · '),
  }))
}

export function validateTransaction(values, selectedRow, bundle, plan) {
  if (values.order_detail && selectedRow && Number(values.qty) > Number(selectedRow.qty)) throw new Error('Qty exceeds the selected order row.')
  if (values.bundle && bundle && Number(values.qty) > Number(bundle.qty)) throw new Error('Qty exceeds the selected bundle.')
  for (const row of values.assignments || []) {
    if (plan && !plan.process_steps.some(step => step.production_process === row.production_process)) {
      throw new Error('Choose a production process from the selected plan.')
    }
  }
  for (const row of values.machine_logs || []) {
    if (row.job_mode === 'Job Started' && (!row.labour || !row.production_process || !values.bundle)) {
      throw new Error('Job Started requires a labour, a production process, and the parent bundle.')
    }
    for (const subject of ['user', 'bundle']) {
      const start = row[subject + '_check_in_at'], end = row[subject + '_check_out_at']
      if (end && (!start || wallTime(end) < wallTime(start))) {
        throw new Error('Check-out must have a corresponding check-in at or before it.')
      }
    }
  }
}

export function wallTime(value) {
  // Frappe accepts minute, second and fractional-second precision in the same site timezone.
  const [date, time] = value.split('T')
  const [hour, minute, second = '00'] = time.split(':')
  const [whole, fraction = ''] = second.split('.')
  return date + 'T' + hour + ':' + minute + ':' + whole + '.' + fraction.padEnd(6, '0')
}
