import { useId, type ComponentProps, type ReactNode } from "react";
import { cn } from "@/lib/cn";

export const NotEnforced = ({ children = "Saved, but not enforced yet." }: { children?: ReactNode }) => <span className="text-warning">{children}</span>;

const CONTROL = "h-9 rounded-lg border border-border bg-canvas px-3 text-sm text-fg disabled:cursor-not-allowed disabled:bg-raised disabled:text-muted";

interface RowProps {
  id: string;
  label: string;
  /** Finishes the sentence after the control. */
  after?: string | undefined;
  note?: ReactNode;
  error?: string | undefined;
  children: (describedBy: string | undefined) => ReactNode;
}

/** One rule written as a sentence, with its control inside. */
function Row({ id, label, after, note, error, children }: RowProps) {
  const ids = [after && `${id}-after`, error && `${id}-error`, note && `${id}-note`].filter(Boolean).join(" ");
  return (
    <div>
      <div className="flex flex-wrap items-center gap-2 text-sm">
        <label htmlFor={id}>{label}</label>
        {children(ids || undefined)}
        {after && <span id={`${id}-after`}>{after}</span>}
      </div>
      {error && (
        <p id={`${id}-error`} className="mt-1.5 text-sm text-danger-text">
          {error}
        </p>
      )}
      {note && (
        <p id={`${id}-note`} className="mt-1.5 text-xs text-muted">
          {note}
        </p>
      )}
    </div>
  );
}

type Shared = Pick<RowProps, "label" | "after" | "note" | "error">;

export function RuleField({ label, after, note, error, money = false, className, ...props }: Shared & { money?: boolean } & ComponentProps<"input">) {
  const id = useId();
  return (
    <Row id={id} label={label} after={after} note={note} error={error}>
      {(describedBy) => (
        <span className="relative">
          {money && (
            <span aria-hidden className="pointer-events-none absolute inset-y-0 left-3 flex items-center text-muted">
              $
            </span>
          )}
          <input
            id={id}
            inputMode={money ? "decimal" : "numeric"}
            autoComplete="off"
            aria-invalid={!!error}
            aria-describedby={describedBy}
            className={cn(CONTROL, money ? "w-26 pl-7" : "w-18", error && "border-danger", className)}
            {...props}
          />
        </span>
      )}
    </Row>
  );
}

export function RuleSelect({ label, after, note, error, className, children, ...props }: Shared & ComponentProps<"select">) {
  const id = useId();
  return (
    <Row id={id} label={label} after={after} note={note} error={error}>
      {(describedBy) => (
        <select id={id} aria-invalid={!!error} aria-describedby={describedBy} className={cn(CONTROL, "cursor-pointer", error && "border-danger", className)} {...props}>
          {children}
        </select>
      )}
    </Row>
  );
}
