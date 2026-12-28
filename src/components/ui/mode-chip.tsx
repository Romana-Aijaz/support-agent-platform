import type { components } from "@/api/schema";
import { cn } from "@/lib/cn";

export type Mode = components["schemas"]["Mode"];

const MODES: Record<Mode, { label: string; style: string }> = {
  suggest_only: { label: "Suggest only", style: "border-border text-muted" },
  auto_with_approval: { label: "Auto with approval", style: "border-primary/50 bg-primary/20 text-fg" },
  auto: { label: "Auto", style: "border-primary bg-primary-strong text-on-primary" },
};
export const ALL_MODES = Object.keys(MODES) as Mode[];

export function ModeChip({ mode }: { mode: Mode }) {
  const { label, style } = MODES[mode];
  return <span className={cn("inline-flex h-5.5 items-center rounded-full border px-2 text-xs font-medium whitespace-nowrap", style)}>{label}</span>;
}
