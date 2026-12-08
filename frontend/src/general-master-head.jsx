import { useEffect, useMemo, useState } from 'react'
import FormLookup from './form-lookup'
import { generalMasterApi } from './api'

export default function GeneralMasterHead({ id, value, onChange, invalid }) {
  const [savedHeads, setSavedHeads] = useState([])
  const [error, setError] = useState(false)
  const [loading, setLoading] = useState(true)
  const [attempt, setAttempt] = useState(0)

  useEffect(() => {
    let cancelled = false
    setError(false)
    setLoading(true)
    generalMasterApi.heads().then(heads => {
      if (!cancelled) setSavedHeads(heads)
    }).catch(() => { if (!cancelled) setError(true) })
      .finally(() => { if (!cancelled) setLoading(false) })
    return () => { cancelled = true }
  }, [attempt])

  const options = useMemo(() => {
    return [...new Set(savedHeads.filter(Boolean))].sort((left, right) => left.localeCompare(right))
  }, [savedHeads])

  return <FormLookup id={id} label="Master Head" required invalid={invalid} value={value}
    placeholder="Search existing master heads" options={options.map(head => ({ label: head, value: head }))}
    loading={loading} error={error ? 'Could not load master heads.' : undefined}
    onRetry={() => setAttempt(current => current + 1)} onValueChange={onChange} />
}
