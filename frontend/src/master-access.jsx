import LoadingIndicator from './loading-indicator'
import { useState, useEffect } from 'react'
import { Navigate, useParams } from 'react-router-dom'
import { Button } from '@codexsun/ui/components/button'
import { request } from './api'

export function useMasterPermission(doctype, type, name = '') {
  const query = new URLSearchParams({ doctype, docname: name, perm_type: type }).toString()
  const [result, setResult] = useState(null)
  const [attempt, setAttempt] = useState(0)
  useEffect(() => {
    if (!doctype) return
    let current = true
    request('/api/method/frappe.client.has_permission?' + query)
      .then(data => { if (current) setResult({ query, allowed: Boolean(data.has_permission) }) })
      .catch(error => { if (current) setResult({ query, error: error.message }) })
    return () => { current = false }
  }, [doctype, query, attempt])
  return { ...(result?.query === query ? result : {}), retry: () => setAttempt(value => value + 1) }
}

export function MasterEntryAccess({ doctype, base, mode, children }) {
  const { name } = useParams()
  const permission = useMasterPermission(doctype, mode === 'new' ? 'create' : 'write', name)
  if (permission.error) return <p role="alert">{permission.error} <Button onClick={permission.retry}>Retry</Button></p>
  if (permission.allowed === undefined) return <LoadingIndicator label="Checking access…" />
  if (!permission.allowed) return <Navigate replace to={base} />
  if (mode === 'legacy') return <Navigate replace to={base + '/' + encodeURIComponent(name) + '/edit'} />
  return children
}
