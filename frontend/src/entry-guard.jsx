import { createContext, useCallback, useContext, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { useBlocker } from 'react-router-dom'
import { Button } from '@codexsun/ui/components/button'

const Guard = createContext(null)

export function EntryGuard({ children }) {
  const entry = useRef({ dirty: false, saving: false })
  const [saving, setSaving] = useState(false)
  const [action, setAction] = useState(null)
  const dialog = useRef(null)
  const shouldBlock = useCallback(({ currentLocation, nextLocation }) =>
    entry.current.dirty && currentLocation.pathname !== nextLocation.pathname, [])
  const blocker = useBlocker(shouldBlock)
  const blocked = blocker.state === 'blocked'
  const pending = blocked || Boolean(action)

  useLayoutEffect(() => {
    if (pending && !dialog.current.open) dialog.current.showModal()
    else if (!pending && dialog.current.open) dialog.current.close()
  }, [pending])

  const guard = useMemo(() => ({
    entry, setSaving,
    leave(callback) {
      if (entry.current.dirty) setAction(() => callback)
      else callback()
    },
    saved() { entry.current.dirty = false },
  }), [])

  function keep() {
    if (blocked) blocker.reset()
    setAction(null)
  }

  function discard() {
    if (entry.current.saving) return
    guard.saved()
    if (blocked) blocker.proceed()
    else action?.()
    setAction(null)
  }

  return <Guard.Provider value={guard}>{children}
    <dialog className="lx-discard-dialog" ref={dialog} aria-labelledby="lx-discard-title"
      onCancel={event => { event.preventDefault(); keep() }}>
      <h2 id="lx-discard-title">Discard unsaved changes?</h2>
      <p>Your edits haven’t been saved.</p>
      <div><Button autoFocus variant="outline" onClick={keep}>Keep editing</Button>
        <Button onClick={discard} disabled={saving}>Discard changes</Button></div>
    </dialog>
  </Guard.Provider>
}

export const useEntryActions = () => useContext(Guard)

export function useEntryGuard(values, initial, saving) {
  const guard = useEntryActions()
  const dirty = initial != null && entrySnapshot(values) !== entrySnapshot(initial)
  useLayoutEffect(() => {
    guard.entry.current = { dirty, saving }
    guard.setSaving(saving)
    function onUnload(event) {
      if (guard.entry.current.dirty) { event.preventDefault(); event.returnValue = '' }
    }
    if (dirty) window.addEventListener('beforeunload', onUnload)
    return () => {
      window.removeEventListener('beforeunload', onUnload)
      guard.entry.current = { dirty: false, saving: false }
      guard.setSaving(false)
    }
  }, [guard, dirty, saving])
  return guard
}

function entrySnapshot(values) {
  return JSON.stringify(values, (key, value) => key === 'rowKey' ? undefined : value)
}
