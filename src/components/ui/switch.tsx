import { cn } from "@/lib/cn";

interface Props {
  label: string;
  checked: boolean;
  disabled?: boolean;
  onChange: (checked: boolean) => void;
}

/** The knob moves as well as the color changing. */
export function Switch({ label, checked, disabled = false, onChange }: Props) {
  return (
    <button
      type="button"
      role="switch"
      aria-label={label}
      aria-checked={checked}
      disabled={disabled}
      onClick={() => onChange(!checked)}
      className={cn("inline-flex h-5 w-9 cursor-pointer items-center rounded-full border p-0.5 disabled:cursor-not-allowed disabled:opacity-60", checked ? "justify-end border-primary bg-primary-strong" : "justify-start border-muted/50 bg-raised")}
    >
      <span aria-hidden className={cn("size-3.5 rounded-full", checked ? "bg-on-primary" : "bg-muted")} />
    </button>
  );
}
