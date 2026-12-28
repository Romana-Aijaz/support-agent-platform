import { ChevronRight } from "lucide-react";
import { LogChip } from "./log-chip";

export function Topbar({ crumbs }: { crumbs: string[] }) {
  return (
    <header className="flex h-topbar shrink-0 items-center justify-between gap-4 border-b border-border px-10">
      <nav aria-label="Breadcrumb">
        <ol className="flex items-center gap-3 text-sm">
          {crumbs.map((crumb, i) => {
            const last = i === crumbs.length - 1;
            return (
              <li key={crumb} aria-current={last ? "page" : undefined} className={last ? "flex items-center gap-3 text-muted" : "font-medium"}>
                {i > 0 && <ChevronRight aria-hidden className="size-4" />}
                {crumb}
              </li>
            );
          })}
        </ol>
      </nav>
      <LogChip />
    </header>
  );
}
