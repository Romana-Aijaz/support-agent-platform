import { cn } from "@/lib/cn";

export const Skeleton = ({ className }: { className?: string }) => <div aria-hidden className={cn("h-3 rounded-md bg-muted/20 motion-safe:animate-pulse", className)} />;

export function SkeletonCard({ label = "Loading" }: { label?: string }) {
  return (
    <div role="status" className="rounded-xl border border-border bg-surface p-3">
      <span className="sr-only">{label}</span>
      <div className="flex items-center gap-3 border-b border-border pb-3">
        <Skeleton className="size-9 rounded-full" />
        <div className="flex-1 space-y-3">
          <Skeleton className="w-1/3" />
          <Skeleton className="h-2" />
        </div>
      </div>
      <div className="mt-3 grid grid-cols-3 gap-6">
        {[0, 1, 2].map((i) => (
          <div key={i} className="space-y-2">
            <Skeleton className="w-1/2" />
            <Skeleton className="w-2/3" />
          </div>
        ))}
      </div>
    </div>
  );
}

const COLUMNS = "grid grid-cols-[1rem_2fr_2fr_4fr_1.5fr] items-center gap-4 px-2 py-2";

export function SkeletonTable({ label = "Loading", rows = 3 }: { label?: string; rows?: number }) {
  return (
    <div role="status">
      <span className="sr-only">{label}</span>
      {Array.from({ length: rows + 1 }, (_, i) => (
        <div key={i} className={cn(COLUMNS, i === 0 ? "bg-raised" : "border-b border-border last:border-0")}>
          <div aria-hidden className="size-3.5 rounded-sm border border-muted/40" />
          <Skeleton className="w-1/2" />
          <Skeleton className={i === 0 ? "w-1/3" : "w-2/3"} />
          <Skeleton className={i === 0 ? "w-1/4" : i % 2 ? "w-2/3" : "w-1/2"} />
          <Skeleton className="w-2/3" />
        </div>
      ))}
    </div>
  );
}
