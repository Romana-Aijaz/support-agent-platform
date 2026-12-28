import { cn } from "@/lib/cn";
import { useId } from "react";
import { ALL_MODES, modeLabel, type Mode } from "./mode-chip";
import { Pill } from "./status-chip";

const TEXT: Record<Mode, string> = {
  suggest_only: "Agent only drafts replies. A person sends them, and no refunds are issued.",
  auto_with_approval: "Agent prepares replies and refunds. Every one of them waits for approval.",
  auto: "Replies follow the send rule. Refunds up to the approval limit go through, and larger ones wait.",
};

interface Props {
  mode: Mode;
  busy?: boolean;
  disabled?: boolean;
  onSelect: (mode: Mode) => void;
}

/** The mode switch as cards. Buttons, not radios, for the same reason as ModeSwitch. */
export function ModeCards({ mode, busy = false, disabled = false, onSelect }: Props) {
  const id = useId();
  return (
    <div role="group" aria-label="Mode" className="grid gap-3.5 lg:grid-cols-3">
      {ALL_MODES.map((m) => (
        <button
          key={m}
          type="button"
          aria-label={modeLabel(m)}
          aria-describedby={`${id}-${m}`}
          aria-pressed={m === mode}
          aria-disabled={busy}
          disabled={disabled}
          onClick={() => !busy && m !== mode && onSelect(m)}
          className={cn(
            "flex cursor-pointer flex-col rounded-lg border px-4 py-3.5 text-left disabled:cursor-not-allowed aria-disabled:cursor-not-allowed aria-disabled:opacity-60",
            m === mode ? "border-primary bg-primary/15" : "border-border not-disabled:hover:bg-raised",
          )}
        >
          <span className="flex min-h-6 w-full flex-wrap items-center justify-between gap-2">
            <span className="text-base font-semibold">{modeLabel(m)}</span>
            {m === mode ? <Pill tone="indigo">Current</Pill> : m === "suggest_only" && <Pill tone="green">For new clients</Pill>}
          </span>
          <span id={`${id}-${m}`} className="mt-1.5 text-sm text-muted">
            {TEXT[m]}
          </span>
        </button>
      ))}
    </div>
  );
}
