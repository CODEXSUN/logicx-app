import type { ReactNode } from 'react'
import { Button } from '@codexsun/ui/components/button'
import { DropdownMenuTrigger } from '@codexsun/ui/components/dropdown-menu'

export function DataTableIconMenuTrigger({
  active = false,
  children,
  label,
}: {
  active?: boolean
  children: ReactNode
  label: string
}) {
  return (
    <DropdownMenuTrigger
      render={<Button aria-label={label} className="relative" size="icon-sm" title={label} variant="outline" />}
    >
      {children}
      {active ? (
        <span aria-hidden="true" className="absolute top-1 right-1 size-1.5 rounded-full bg-primary" />
      ) : null}
    </DropdownMenuTrigger>
  )
}
