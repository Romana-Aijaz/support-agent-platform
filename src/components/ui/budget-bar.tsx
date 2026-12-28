import { cn } from "@/lib/cn";
import { formatPercent, formatSpend } from "@/lib/format";

const FILL = { ok: "bg-primary", high: "bg-warning", reached: "bg-danger" };

/** A budget of zero is already used up: the API refuses new runs once cost reaches the budget. */
const ratioOf = (costCents: number, budgetCents: number): number => (budgetCents > 0 ? costCents / budgetCents : 1);

export function budgetLevel(costCents: number, budgetCents: number): keyof typeof FILL {
  const ratio = ratioOf(costCents, budgetCents);
  return ratio >= 1 ? "reached" : ratio >= 0.8 ? "high" : "ok";
}

interface Props {
  /** Whose budget, for the accessible label. */
  name: string;
  costCents: number;
  budgetCents: number;
}

/** The numbers are always shown above the bar, so the color is never the only sign. */
export function BudgetBar({ name, costCents, budgetCents }: Props) {
  const ratio = ratioOf(costCents, budgetCents);
  const width = Math.min(ratio, 1) * 100;
  const level = budgetLevel(costCents, budgetCents);
  return (
    <div>
      <div className="mb-2 flex justify-between gap-2 text-sm">
        <span className="text-muted">This month&apos;s cost</span>
        <span className="font-medium">{formatSpend(costCents, budgetCents)}</span>
      </div>
      <div
        role="progressbar"
        aria-label={`${name} monthly budget, ${formatPercent(ratio)} used`}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={Math.floor(width)}
        aria-valuetext={formatSpend(costCents, budgetCents)}
        className="h-2 overflow-hidden rounded-full bg-border"
      >
        <div data-level={level} className={cn("h-full rounded-full", FILL[level])} style={{ width: `${width}%` }} />
      </div>
    </div>
  );
}
