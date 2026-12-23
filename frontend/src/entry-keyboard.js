import { useEffect } from 'react'

const saveSelector = '[data-entry-save="true"]'
const inputs = 'input:not([type="hidden"]),select,textarea'
const controls = inputs + ',button,a[href],[tabindex]'

export function entryControls(form, selector = controls) {
  return [...form.querySelectorAll(selector)].filter(el =>
    el.tabIndex >= 0 && !el.matches(':disabled,[readonly],[aria-readonly="true"]') &&
    !el.closest('[hidden],[inert],[aria-hidden="true"],[aria-disabled="true"]') &&
    el.checkVisibility({ visibilityProperty: true }))
    .sort((a, b) => (a.tabIndex || Infinity) - (b.tabIndex || Infinity))
}

export function advanceEntry(input) {
  const fields = entryControls(input.closest('form'), inputs)
  const next = fields[fields.indexOf(input) + 1] || document.querySelector(saveSelector)
  next?.focus()
}

export function useEntryKeyboard(container) {
  useEffect(() => {
    const form = container.current.querySelector('form')
    if (!form) return
    let lastEscape
    const reset = () => { lastEscape = null }
    function handle(event) {
      const target = event.target
      const save = document.querySelector(saveSelector)
      const inside = form.contains(target)
      if (event.key !== 'Escape') reset()
      if (event.defaultPrevented || document.querySelector('dialog[open],[aria-modal="true"]')) return
      if (event.isComposing || event.keyCode === 229) {
        // Let the browser finish composition without forwarding Enter to form navigation.
        if (inside && event.key === 'Enter') event.stopPropagation()
        return
      }
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 's' && !event.altKey) {
        event.preventDefault()
        event.stopPropagation()
        if (!event.repeat && !save?.disabled) form.requestSubmit()
        return
      }
      if (!inside && target !== save) return
      if (event.ctrlKey || event.metaKey || event.altKey) return
      if (event.key === 'Escape') {
        const first = lastEscape !== target
        const openLookup = target.matches('input[role="combobox"][aria-expanded="true"]')
        const hasText = Boolean(target.value && target.selectionStart != null)
        event.preventDefault()
        if (event.repeat) { event.stopPropagation(); return }
        lastEscape = target
        if (first && (hasText || openLookup)) {
          if (hasText) target.select()
          // The lookup closes its own results while retaining the visible query.
          if (!openLookup) event.stopPropagation()
        } else {
          event.stopPropagation()
          const order = entryControls(form)
          const previous = target === save ? order.at(-1) : order[order.indexOf(target) - 1]
          previous?.focus()
        }
      } else if (event.key === 'Enter' && !event.shiftKey && target === save) {
        event.preventDefault()
        event.stopPropagation()
        if (!event.repeat && !save.disabled) form.requestSubmit()
      } else if (event.key === 'Enter' && !event.shiftKey && inside && target.matches(inputs)) {
        if (target.matches('[role="combobox"][aria-expanded="true"]')) return
        event.preventDefault()
        event.stopPropagation()
        advanceEntry(target)
      } else if (event.key === 'Tab' && save) {
        const order = entryControls(form)
        const position = order.indexOf(target)
        let next
        if (target === save && event.shiftKey) next = order.at(-1)
        else if (position >= 0) next = event.shiftKey ? order[position - 1] : order[position + 1] || save
        if (next) {
          event.preventDefault()
          next.focus()
        }
      }
    }
    document.addEventListener('keydown', handle, true)
    for (const type of ['focusin', 'focusout', 'input', 'pointerdown']) document.addEventListener(type, reset, true)
    return () => {
      document.removeEventListener('keydown', handle, true)
      for (const type of ['focusin', 'focusout', 'input', 'pointerdown']) document.removeEventListener(type, reset, true)
    }
  }, [container])
}
