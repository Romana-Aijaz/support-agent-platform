import { cn } from "@/lib/cn";
import { ALL_MODES, modeLabel, type Mode } from "./mode-chip";

interface Props {
  mode: Mode;
  /** A change is being saved. */
  busy?: boolean;
  onSelect: (mode: Mode) => void;
}

/** Buttons, not radios: arrow keys on a radio group would change the mode while someone is only looking. */
export function ModeSwitch({ mode, busy = false, onSelect }: Props) {
  return (
    <div role="group" aria-label="Mode" className="inline-flex gap-1 rounded-lg border border-border bg-raised/50 p-1">
      {ALL_MODES.map((m) => (
        <button
          key={m}
          type="button"
          aria-pressed={m === mode}
          aria-disabled={busy}
          onClick={() => !busy && m !== mode && onSelect(m)}
          className={cn(
            "h-7 cursor-pointer rounded-md px-2.5 text-sm font-medium whitespace-nowrap aria-disabled:cursor-not-allowed aria-disabled:opacity-60",
            m === mode ? "bg-primary-strong text-on-primary" : "text-muted hover:bg-raised hover:text-fg",
          )}
        >
          {modeLabel(m)}
        </button>
      ))}
    </div>
  );
}
