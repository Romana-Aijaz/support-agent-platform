import { cn } from "@/lib/cn";
import { formatPercent } from "@/lib/format";

const FILL = { ok: "bg-primary", high: "bg-warning", reached: "bg-danger" };

/** A limit of zero is already used up. */
const ratioOf = (used: number, limit: number): number => (limit > 0 ? used / limit : 1);

export function meterLevel(used: number, limit: number): keyof typeof FILL {
  const ratio = ratioOf(used, limit);
  return ratio >= 1 ? "reached" : ratio >= 0.8 ? "high" : "ok";
}

/** Only the bar. Always show the numbers near it, so the color is never the only sign. */
export function Meter({ label, used, limit, valueText }: { label: string; used: number; limit: number; valueText: string }) {
  const ratio = ratioOf(used, limit);
  const width = Math.min(ratio, 1) * 100;
  const level = meterLevel(used, limit);
  return (
    <div
      role="progressbar"
      aria-label={`${label}, ${formatPercent(ratio)} used`}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={Math.floor(width)}
      aria-valuetext={valueText}
      className="h-2 overflow-hidden rounded-full bg-border"
    >
      <div data-level={level} className={cn("h-full rounded-full", FILL[level])} style={{ width: `${width}%` }} />
    </div>
  );
}
