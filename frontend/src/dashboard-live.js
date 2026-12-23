import { useCallback, useEffect, useState } from 'react'
import { request } from './api'

const pollInterval = 12000
export const formatNumber = value => value == null ? '—' : Number(value).toLocaleString('en-IN', { maximumFractionDigits: 1 })
const clock = new Intl.DateTimeFormat('en-IN', {
  timeZone: 'Asia/Kolkata', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23',
})
export function displayTime(value) {
  if (!value) return '—'
  const date = new Date(value)
  return Number.isNaN(date.getTime()) ? '—' : clock.format(date) + ' IST'
}

// Clear the visible snapshot on scope changes, failures and backgrounding.
// Late responses from a previous line or session must never repopulate the board.
export function useLiveResource(url) {
  const [snapshot, setSnapshot] = useState(null)
  const [attempt, setAttempt] = useState(0)
  const refresh = useCallback(() => setAttempt(count => count + 1), [])
  useEffect(() => {
    if (!url) return
    let cancelled = false, pending, timer
    async function load() {
      clearTimeout(timer)
      pending?.abort()
      if (document.hidden) { setSnapshot(null); return }
      const controller = new AbortController()
      pending = controller
      const timeout = setTimeout(() => controller.abort(), 10000)
      try {
        const data = await request(url, { cache: 'no-store', signal: controller.signal })
        if (!cancelled && pending === controller) setSnapshot({ url, data, refreshed: Date.now() })
      } catch (error) {
        if (!cancelled && pending === controller) {
          setSnapshot({ url, error: error.name === 'AbortError' ? 'The refresh timed out.' : error.message })
        }
      } finally {
        clearTimeout(timeout)
        if (!cancelled && pending === controller && !document.hidden) timer = setTimeout(load, pollInterval)
      }
    }
    function visible() {
      if (document.hidden) {
        clearTimeout(timer)
        const last = pending
        pending = null
        last?.abort()
        setSnapshot(null)
      } else load()
    }
    load()
    document.addEventListener('visibilitychange', visible)
    return () => {
      cancelled = true
      pending?.abort()
      clearTimeout(timer)
      document.removeEventListener('visibilitychange', visible)
    }
  }, [url, attempt])
  return { ...(url && snapshot?.url === url ? snapshot : {}), refresh }
}
