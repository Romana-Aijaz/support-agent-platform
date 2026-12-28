import type { LucideIcon } from "lucide-react";
import type { ReactNode } from "react";

interface Props {
  icon: LucideIcon;
  title: string;
  children: ReactNode;
  /** One small row, for use inside a card. */
  compact?: boolean;
}

export function EmptyState({ icon: Icon, title, children, compact = false }: Props) {
  if (compact) {
    return (
      <div className="flex gap-3">
        <Icon aria-hidden className="mt-0.5 size-5 shrink-0 text-muted" />
        <div>
          <h3 className="text-sm font-medium">{title}</h3>
          <div className="text-xs text-muted">{children}</div>
        </div>
      </div>
    );
  }
  return (
    <div className="flex flex-col items-center rounded-xl border border-border bg-surface px-6 py-16 text-center">
      <Icon aria-hidden className="mb-4 size-8 text-muted" />
      <h2 className="text-lg font-semibold">{title}</h2>
      <div className="mt-1 text-sm text-muted">{children}</div>
    </div>
  );
}
