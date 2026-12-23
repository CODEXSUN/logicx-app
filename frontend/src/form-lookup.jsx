import { createPortal } from 'react-dom'
import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { Input } from '@codexsun/ui/components/input'
import { Button } from '@codexsun/ui/components/button'

import { advanceEntry } from './entry-keyboard'

export default function FormLookup({ id, label, value, options = [], onValueChange, placeholder, required, invalid,
  disabled, allowCustom = false, loading, error, onRetry }) {
  const [open, setOpen] = useState(false)
  const [query, setQuery] = useState(null)
  const [index, setIndex] = useState(0)
  const panel = useRef(null)
  const selected = options.find(option => option.value === value)
  const needle = (query || '').trim().toLocaleLowerCase()
  const matches = options.filter(option => option.label.toLocaleLowerCase().includes(needle))
  const active = Math.min(index, matches.length - 1)
  const optionId = pos => id + '-result-' + pos
  const listId = id + '-results'
  const isOpen = open && !disabled

  useLayoutEffect(() => {
    if (!isOpen) return
    const input = document.getElementById(id)
    const drawer = panel.current
    function place() {
      const rect = input.getBoundingClientRect()
      const viewport = window.visualViewport
      const top = viewport?.offsetTop || 0
      const bottom = top + (viewport?.height || innerHeight)
      let start = top + 72, end = bottom - 12
      if (rect.right > drawer.getBoundingClientRect().left - 8) {
        const height = Math.min(360, (bottom - top) * 0.4)
        if (bottom - rect.bottom >= rect.top - top) {
          start = Math.max(top + 4, rect.bottom + 6)
          end = Math.min(end, start + height)
        } else {
          end = Math.min(bottom - 4, rect.top - 6)
          start = Math.max(top + 4, end - height)
        }
      }
      drawer.style.top = start + 'px'
      drawer.style.height = Math.max(0, end - start) + 'px'
    }
    place()
    function outside(event) {
      if (event.target !== input && !drawer.contains(event.target)) setOpen(false)
    }
    window.addEventListener('resize', place)
    document.addEventListener('scroll', place, true)
    document.addEventListener('pointerdown', outside, true)
    window.visualViewport?.addEventListener('resize', place)
    window.visualViewport?.addEventListener('scroll', place)
    return () => {
      window.removeEventListener('resize', place)
      document.removeEventListener('scroll', place, true)
      document.removeEventListener('pointerdown', outside, true)
      window.visualViewport?.removeEventListener('resize', place)
      window.visualViewport?.removeEventListener('scroll', place)
    }
  }, [id, isOpen])

  useEffect(() => {
    if (isOpen && active >= 0) document.getElementById(id + '-result-' + active)?.scrollIntoView({ block: 'nearest' })
  }, [active, id, isOpen, query])

  function activate() {
    setQuery(null)
    setIndex(0)
    setOpen(true)
  }
  function choose(next) {
    onValueChange(next)
    setOpen(false)
    setQuery(null)
    advanceEntry(document.getElementById(id))
  }
  function keyDown(event) {
    if (event.nativeEvent.isComposing) return
    if (event.key === 'Escape' && isOpen) {
      event.preventDefault(); event.stopPropagation(); setOpen(false)
    } else if (['ArrowUp','ArrowDown'].includes(event.key)) {
      event.preventDefault()
      if (!isOpen) activate()
      else if (matches.length) setIndex((active + (event.key === 'ArrowUp' ? -1 : 1) + matches.length) % matches.length)
    } else if (event.key === 'Enter' && !event.shiftKey && !event.ctrlKey && !event.metaKey && !event.altKey) {
      event.preventDefault(); event.stopPropagation()
      if (!isOpen) activate()
      else if (error && onRetry) onRetry()
      else if (allowCustom && query !== null && !matches.length) choose(query)
      else if (!loading && !error && matches[active]) choose(matches[active].value)
    }
  }
  return <>
    <Input id={id} role="combobox" data-lookup-trigger="" aria-label={label} aria-expanded={isOpen} aria-autocomplete="list"
      aria-controls={isOpen ? listId : undefined} aria-activedescendant={isOpen && !error && !loading && active >= 0 ? optionId(active) : undefined}
      autoComplete="off" disabled={disabled} aria-required={required} aria-invalid={invalid} placeholder={placeholder || 'Search ' + label}
      value={query !== null ? query : selected?.label || value || ''}
      onFocus={event => { activate(); event.target.select() }} onClick={() => { if (!isOpen) activate() }}
      onBlur={() => { setOpen(false); setQuery(null) }} onKeyDown={keyDown} onChange={event => {
        const text = event.target.value
        setQuery(text); setIndex(0); setOpen(true)
        if (allowCustom) onValueChange(text)
      }} />
    {isOpen && createPortal(<aside ref={panel} aria-label={label + ' lookup drawer'}
      className="fixed right-3 z-40 flex w-80 max-w-[calc(100vw-1.5rem)] flex-col overflow-hidden rounded-2xl border bg-card text-card-foreground shadow-xl">
      <header className="flex min-h-12 items-center border-b bg-muted/30 px-4 text-sm font-semibold">Search {label}</header>
      <div id={listId} role="listbox" aria-label={label + ' results'} className="min-h-0 overflow-y-auto p-3">
        {!loading && !error && matches.map((option, pos) => <button type="button" id={optionId(pos)} key={option.value} role="option"
          aria-selected={option.value === value} tabIndex={-1} className={'block w-full rounded-md px-3 py-2 text-left text-sm hover:bg-accent ' + (pos === active ? 'bg-accent text-accent-foreground' : '')}
          onMouseDown={event => event.preventDefault()} onClick={() => choose(option.value)}>{option.label}</button>)}
      </div>
      {loading ? <p role="status" className="px-4 pb-3 text-sm">Loading…</p> : error ? <div role="alert" className="px-4 pb-3 text-sm">{error}
        {onRetry && <Button size="sm" type="button" variant="outline" tabIndex={-1} onMouseDown={e => e.preventDefault()} onClick={onRetry}>Retry</Button>}</div> :
        !matches.length && <p role="status" className="px-4 pb-3 text-sm text-muted-foreground">No matching values.</p>}
    </aside>, document.body)}
  </>
}
