import { createContext, useContext, useEffect, useLayoutEffect, useMemo } from 'react'
import { useLocation } from 'react-router-dom'

const EntryVisit = createContext(null)
const controls = 'input:not([type="hidden"]),select,textarea,button[role="combobox"],button[data-lookup-trigger]'

export function EntryFocusBoundary({ children }) {
  const { pathname } = useLocation()
  const visit = useMemo(() => ({ finished: false }), [pathname])
  useLayoutEffect(() => {
    if (!/\/(new|edit)\/?$/.test(pathname)) return
    const interacted = () => { visit.finished = true }
    const events = ['pointerdown', 'keydown', 'click', 'input', 'wheel']
    events.forEach(type => document.addEventListener(type, interacted, true))
    return () => events.forEach(type => document.removeEventListener(type, interacted, true))
  }, [pathname, visit])
  return <EntryVisit.Provider value={visit}>{children}</EntryVisit.Provider>
}

export function useInitialEntryFocus(container) {
  const visit = useContext(EntryVisit)
  useEffect(() => {
    if (!visit || visit.finished) return
    let frame
    const observer = new MutationObserver(schedule)
    function stop() {
      cancelAnimationFrame(frame)
      observer.disconnect()
    }
    function focus() {
      if (visit.finished || !container.current) return stop()
      if (document.querySelector('[data-mobile="true"][data-slot="sidebar"]')) return
      const form = container.current.querySelector('form')
      if (!form) return
      if (form.contains(document.activeElement) || document.querySelector('dialog[open]')) {
        visit.finished = true
        return stop()
      }
      const first = [...form.querySelectorAll(controls)].find(control =>
        !control.matches(':disabled,[readonly],[aria-readonly="true"],[tabindex="-1"]') &&
        !control.closest('[inert],[hidden],[aria-hidden="true"],[aria-disabled="true"]') &&
        control.checkVisibility({ visibilityProperty: true, opacityProperty: true }))
      if (first) {
        visit.finished = true
        stop()
        first.focus()
      }
    }
    function schedule() {
      cancelAnimationFrame(frame)
      frame = requestAnimationFrame(focus)
    }
    observer.observe(document.body, { subtree: true, childList: true, attributes: true,
      attributeFilter: ['disabled', 'readonly', 'hidden', 'inert', 'aria-hidden', 'aria-disabled', 'style', 'class'] })
    schedule()
    return stop
  }, [container, visit])
}

