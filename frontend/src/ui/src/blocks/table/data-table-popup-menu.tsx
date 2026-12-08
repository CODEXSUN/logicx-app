import { useEffect, useRef, useState, type ReactNode } from 'react'
import { Check } from 'lucide-react'
import { Button } from '@codexsun/ui/components/button'

export type DataTablePopupMenuOption = {
  checked: boolean
  count?: number
  heading?: string
  label: string
  onSelect: () => void
}

export function DataTablePopupMenu({
  active = false,
  actionLabel,
  icon,
  label,
  onAction,
  options,
  title,
  keepOpenOnSelect = false,
}: {
  active?: boolean
  actionLabel: string
  icon: ReactNode
  label: string
  onAction: () => void
  options: DataTablePopupMenuOption[]
  title: string
  keepOpenOnSelect?: boolean
}) {
  const [open, setOpen] = useState(false)
  const rootRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (!open) return
    function closeOutside(event: PointerEvent) {
      if (event.target instanceof Node && !rootRef.current?.contains(event.target)) setOpen(false)
    }
    function closeOnEscape(event: KeyboardEvent) {
      if (event.key === 'Escape') {
        setOpen(false)
        rootRef.current?.querySelector('button')?.focus()
      }
    }
    document.addEventListener('pointerdown', closeOutside)
    document.addEventListener('keydown', closeOnEscape)
    return () => {
      document.removeEventListener('pointerdown', closeOutside)
      document.removeEventListener('keydown', closeOnEscape)
    }
  }, [open])

  return (
    <div className="relative" ref={rootRef}>
      <Button
        aria-expanded={open}
        aria-haspopup="menu"
        aria-label={label}
        className="relative"
        onClick={() => setOpen(value => !value)}
        size="icon-sm"
        title={label}
        variant="outline"
      >
        {icon}
        {active ? <span aria-hidden="true" className="absolute right-1 top-1 size-1.5 rounded-full bg-primary" /> : null}
      </Button>
      {open ? <div
        aria-label={title}
        className="absolute right-0 top-full z-50 mt-2 max-h-[min(70vh,24rem)] w-64 overflow-y-auto rounded-lg border bg-popover p-0 text-popover-foreground shadow-lg ring-1 ring-foreground/10"
        role="menu"
      >
        <div className="flex items-center justify-between gap-4 border-b px-3 py-2.5">
          <span className="text-sm font-medium">{title}</span>
          <button className="text-sm text-muted-foreground transition-colors hover:text-foreground" onClick={() => { onAction(); setOpen(false) }} type="button">
            {actionLabel}
          </button>
        </div>
        <div className="grid gap-1 p-2">
          {options.map((option, index) => <div key={`${option.label}-${index}`}>
            {option.heading ? <div className="px-2.5 pb-1 pt-2 text-xs font-semibold text-muted-foreground">{option.heading}</div> : null}
            <button
              aria-checked={option.checked}
              className="flex min-h-10 w-full items-center gap-2 rounded-md px-2.5 py-2 text-left text-sm outline-none hover:bg-accent hover:text-accent-foreground focus-visible:bg-accent focus-visible:text-accent-foreground"
              onClick={() => { option.onSelect(); if (!keepOpenOnSelect) setOpen(false) }}
              role="menuitemcheckbox"
              type="button"
            >
              <span className="flex size-4 shrink-0 items-center justify-center">{option.checked ? <Check className="size-4" /> : null}</span>
              <span className="min-w-0 flex-1">{option.label}</span>
              {option.count !== undefined ? <span className="rounded-full bg-muted px-1.5 text-xs tabular-nums text-muted-foreground">{option.count}</span> : null}
            </button>
          </div>)}
        </div>
      </div> : null}
    </div>
  )
}
