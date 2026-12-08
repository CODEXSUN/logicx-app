import { useLayoutEffect } from 'react'
import { Input } from '@codexsun/ui/components/input'

export default function OrderOcr({ id, mode, changeMode, value, onChange, invalid }) {
  const manual = mode === 'Manual'
  useLayoutEffect(() => {
    if (manual) document.getElementById(id)?.focus()
  }, [id, manual])

  return <div className="flex flex-wrap items-center gap-2">
    <select id={manual ? id + '-mode' : id} aria-label="OCR entry mode" value={mode} onChange={event => changeMode(event.target.value)}
      className="h-9 rounded-md border bg-background px-2 text-sm">
      <option>Auto</option><option>Manual</option>
    </select>
    {manual ? <Input id={id} className="min-w-0 flex-1" value={value} aria-required="true"
      aria-invalid={invalid} onChange={event => onChange(event.target.value)} /> :
      <span className="text-sm text-muted-foreground">Assigned on Save.</span>}
  </div>
}
