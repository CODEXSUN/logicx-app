import type { ReactNode } from 'react';
import { Columns3, Filter, Search, X } from 'lucide-react';
import { Input } from '@codexsun/ui/components/input';
import { Badge } from '@codexsun/ui/components/badge';
import { DataTablePopupMenu } from './data-table-popup-menu';
import { TopologyRegion, type InterfaceTopologyController } from '@codexsun/ui/features/interface-topology';

export type DataTableColumnControl = {
  id: string;
  label: string;
  onVisibleChange: (visible: boolean) => void;
  visible: boolean;
};

export function DataTableToolbar({
  columns,
  filters,
  onSearchChange,
  search,
  searchPlaceholder,
  topology,
  topologyIds,
  filterOptions,
  filterValue,
  selectedFilterLabel,
  selectedFilterCount,
  onFilterChange,
}: {
  columns: DataTableColumnControl[];
  filters?: ReactNode;
  onSearchChange: (value: string) => void;
  search: string;
  searchPlaceholder: string;
  topology?: InterfaceTopologyController;
  topologyIds?: { searchBar?: string; columnFilter?: string };
  filterOptions?: readonly { label: string; value: string; count?: number }[];
  filterValue?: string;
  selectedFilterLabel?: string;
  selectedFilterCount?: number;
  onFilterChange?: (value: string) => void;
}) {
  const searchBar = (
    <label className="relative w-full min-w-0 sm:max-w-3xl">
      <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" />
      <span className="sr-only">{searchPlaceholder}</span>
      <Input
        className="h-8 pl-9"
        onChange={(event) => onSearchChange(event.target.value)}
        placeholder={searchPlaceholder}
        value={search}
      />
    </label>
  );
  const filterMenu =
    filterOptions?.length && onFilterChange ? (
      <DataTablePopupMenu
        active={Boolean(filterValue)}
        actionLabel="Clear"
        icon={<Filter />}
        label="Status filter"
        onAction={() => onFilterChange('')}
        options={[
          { label: 'All records', checked: !filterValue, onSelect: () => onFilterChange('') },
          ...filterOptions.map(option => ({ ...option, checked: filterValue === option.value, onSelect: () => onFilterChange(option.value) })),
        ]}
        title="Filter options"
      />
    ) : null;
  const columnFilter = (
    <DataTablePopupMenu
      actionLabel="Show all"
      icon={<Columns3 />}
      label="Columns"
      onAction={() => columns.forEach(column => column.onVisibleChange(true))}
      options={columns.map(column => ({ label: column.label, checked: column.visible, onSelect: () => column.onVisibleChange(!column.visible) }))}
      title="Visible columns"
      keepOpenOnSelect
    />
  );

  return (
    <div className="flex flex-col gap-2 rounded-md border bg-card p-2 shadow-sm sm:flex-row sm:items-center">
      {topology && topologyIds?.searchBar ? (
        <TopologyRegion as="div" className="w-full min-w-0 sm:max-w-3xl" id={topologyIds.searchBar} topology={topology}>
          {searchBar}
        </TopologyRegion>
      ) : (
        searchBar
      )}
      <div className="flex flex-wrap items-center gap-2 sm:ml-auto">
        {selectedFilterLabel ? <Badge className="h-8 gap-2 rounded-md border bg-muted/50 px-2.5 text-foreground" variant="outline">
          <span>{selectedFilterLabel}</span>
          {selectedFilterCount !== undefined ? <span className="rounded-full bg-muted px-1.5 text-xs tabular-nums">{selectedFilterCount}</span> : null}
          <button aria-label={`Clear ${selectedFilterLabel} filter`} className="rounded-sm text-muted-foreground hover:text-foreground" onClick={() => onFilterChange?.('')} type="button"><X className="size-3.5" /></button>
        </Badge> : null}
        {filters}
        {filterMenu}
        {topology && topologyIds?.columnFilter ? (
          <TopologyRegion as="div" id={topologyIds.columnFilter} topology={topology}>
            {columnFilter}
          </TopologyRegion>
        ) : (
          columnFilter
        )}
      </div>
    </div>
  );
}
