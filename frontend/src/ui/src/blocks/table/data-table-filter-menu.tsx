import { Funnel } from 'lucide-react'
import { DataTablePopupMenu } from './data-table-popup-menu'

export type DataTableFilterOption<TValue extends string> = {
  checked: boolean
  count?: number
  dividerBefore?: boolean
  label: string
  value: TValue
}

export function DataTableFilterMenu<TValue extends string>({
  activeCount = 0,
  clearLabel = 'Clear',
  label = 'Filters',
  onClear,
  onSelect,
  options,
  title = 'Filter options',
}: {
  activeCount?: number
  clearLabel?: string
  label?: string
  onClear: () => void
  onSelect: (value: TValue) => void
  options: DataTableFilterOption<TValue>[]
  title?: string
}) {
  return (
    <DataTablePopupMenu
      active={activeCount > 0}
      actionLabel={clearLabel}
      icon={<Funnel />}
      label={label}
      onAction={onClear}
      options={options.map(option => ({ ...option, onSelect: () => onSelect(option.value) }))}
      title={title}
    />
  )
}
