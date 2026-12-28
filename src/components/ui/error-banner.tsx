import { TriangleAlert } from "lucide-react";
import type { ReactNode } from "react";

export function ErrorBanner({ children, action }: { children: ReactNode; action?: ReactNode }) {
  return (
    <div role="alert" className="flex items-center gap-3 rounded-lg border border-danger bg-danger/15 px-4 py-3 text-sm">
      <TriangleAlert aria-hidden className="size-4.5 shrink-0 text-danger" />
      <div className="flex-1">{children}</div>
      {action}
    </div>
  );
}
