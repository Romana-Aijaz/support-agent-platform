import { useId, type ComponentProps, type ReactNode } from "react";
import { cn } from "@/lib/cn";

interface Props extends ComponentProps<"input"> {
  label: string;
  error?: string | undefined;
  /** Sits at the right end of the label row. */
  labelAction?: ReactNode;
  /** Sits inside the field, at the left, such as a currency sign. */
  leading?: ReactNode;
  /** Sits inside the field, at the right. */
  trailing?: ReactNode;
}

export function TextField({ label, error, labelAction, leading, trailing, className, id, ...props }: Props) {
  const generated = useId();
  const inputId = id ?? generated;
  const errorId = `${inputId}-error`;
  return (
    <div>
      <div className="mb-2 flex items-center justify-between text-sm">
        <label htmlFor={inputId} className="font-medium">
          {label}
        </label>
        {labelAction}
      </div>
      <div className="relative">
        {leading && <div className="pointer-events-none absolute inset-y-0 left-3 flex items-center text-muted">{leading}</div>}
        <input
          id={inputId}
          aria-invalid={!!error}
          aria-describedby={error ? errorId : undefined}
          className={cn("h-9 w-full rounded-lg border border-border bg-canvas px-3 text-fg placeholder:text-muted disabled:cursor-not-allowed disabled:bg-raised disabled:text-muted", leading && "pl-7", trailing && "pr-11", error && "border-danger", className)}
          {...props}
        />
        {trailing && <div className="absolute inset-y-0 right-1 flex items-center">{trailing}</div>}
      </div>
      {error && (
        <p id={errorId} className="mt-1.5 text-sm text-danger">
          {error}
        </p>
      )}
    </div>
  );
}
