import { Ellipsis } from "lucide-react";
import { Button } from "@codexsun/ui/components/button";

export const listPageSize = 100;

export function RowActionsHeading() {
  return <span className="inline-flex w-7 justify-center align-middle text-muted-foreground"><Ellipsis aria-hidden="true" className="size-4" /><span className="sr-only">Actions</span></span>;
}

export function FixedListPagination({ total, page, onChange }: { total: number; page: number; onChange: (page: number) => void }) {
  const count = Math.ceil(total / listPageSize);
  if (count <= 1) return null;
  return <nav aria-label="List pagination" className="flex flex-wrap items-center justify-end gap-3 border-t px-3 py-2 text-sm">
    <span>{page * listPageSize + 1}–{Math.min((page + 1) * listPageSize, total)} of {total}</span>
    <Button size="sm" variant="outline" disabled={page === 0} onClick={() => onChange(page - 1)}>Previous</Button>
    <Button size="sm" variant="outline" disabled={page >= count - 1} onClick={() => onChange(page + 1)}>Next</Button>
  </nav>;
}
