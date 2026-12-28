import { formatSpend } from "@/lib/format";
import { Meter, meterLevel } from "./meter";

/** A budget of zero is already used up: the API refuses new runs once cost reaches the budget. */
export const budgetLevel = meterLevel;

interface Props {
  /** Whose budget, for the accessible label. */
  name: string;
  costCents: number;
  budgetCents: number;
  /** Leaves out the numbers. Only for a place that already shows them. */
  barOnly?: boolean;
}

/** The numbers are always shown with the bar, so the color is never the only sign. */
export function BudgetBar({ name, costCents, budgetCents, barOnly = false }: Props) {
  const spend = formatSpend(costCents, budgetCents);
  return (
    <div>
      {!barOnly && (
        <div className="mb-2 flex justify-between gap-2 text-sm">
          <span className="text-muted">This month&apos;s cost</span>
          <span className="font-medium">{spend}</span>
        </div>
      )}
      <Meter label={`${name} monthly budget`} used={costCents} limit={budgetCents} valueText={spend} />
    </div>
  );
}
