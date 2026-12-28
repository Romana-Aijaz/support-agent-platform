"use client";

import { LoaderCircle, Octagon, TriangleAlert } from "lucide-react";
import { AlertDialog } from "radix-ui";
import { useRef, useState, type ReactNode } from "react";
import { cn } from "@/lib/cn";
import { Button } from "./button";

/** The look of the dialog on its own, so /design can show it without opening one. */
export function ConfirmPanel({ destructive, title, children, actions }: { destructive: boolean; title: ReactNode; children: ReactNode; actions: ReactNode }) {
  const Icon = destructive ? Octagon : TriangleAlert;
  return (
    <div className={cn("flex h-full flex-col justify-between gap-8 rounded-xl border bg-surface p-4", destructive ? "border-danger" : "border-border")}>
      <div className="flex gap-3">
        <Icon aria-hidden className={cn("mt-0.5 size-6 shrink-0", destructive ? "text-danger" : "text-warning")} />
        <div className="space-y-2">
          {title}
          {children}
        </div>
      </div>
      <div className="flex justify-end gap-3">{actions}</div>
    </div>
  );
}

export const confirmTitleClass = "text-base font-semibold";
export const confirmTextClass = "text-sm text-muted";

interface Props {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  description: ReactNode;
  confirmLabel: string;
  /** Red border and button. For actions that stop or remove something. */
  destructive?: boolean;
  /** The dialog waits for a returned promise, closes when it resolves, and stays open with an error if it rejects. */
  onConfirm: () => unknown;
}

export function ConfirmDialog({ open, onOpenChange, title, description, confirmLabel, destructive = false, onConfirm }: Props) {
  const [pending, setPending] = useState(false);
  const [failed, setFailed] = useState(false);
  const busy = useRef(false); // Blocks a second click before the pending state has rendered.
  const opener = useRef<Element | null>(null);

  const change = (next: boolean) => {
    if (busy.current) return;
    setFailed(false);
    onOpenChange(next);
  };

  const confirm = async () => {
    if (busy.current) return;
    busy.current = true;
    setPending(true);
    setFailed(false);
    let ok = true;
    try {
      await onConfirm();
    } catch {
      ok = false;
    }
    busy.current = false;
    setPending(false);
    if (ok) onOpenChange(false);
    else setFailed(true);
  };

  return (
    <AlertDialog.Root open={open} onOpenChange={change}>
      <AlertDialog.Portal>
        <AlertDialog.Overlay className="fixed inset-0 z-50 bg-canvas/80" />
        <AlertDialog.Content
          className="fixed top-1/2 left-1/2 z-50 w-[calc(100%-2rem)] max-w-md -translate-x-1/2 -translate-y-1/2"
          onOpenAutoFocus={() => {
            opener.current = document.activeElement;
          }}
          onCloseAutoFocus={(event) => {
            // Radix only returns focus to its own trigger, and this dialog has none.
            event.preventDefault();
            if (opener.current instanceof HTMLElement) opener.current.focus();
          }}
        >
          <ConfirmPanel
            destructive={destructive}
            title={<AlertDialog.Title className={confirmTitleClass}>{title}</AlertDialog.Title>}
            actions={
              <>
                <AlertDialog.Cancel asChild>
                  <Button variant="secondary" aria-disabled={pending}>
                    Cancel
                  </Button>
                </AlertDialog.Cancel>
                {/* aria-disabled, not disabled: a disabled button would drop focus out of the dialog. */}
                <Button variant={destructive ? "danger" : "primary"} aria-disabled={pending} aria-busy={pending} onClick={() => void confirm()}>
                  {pending && <LoaderCircle aria-hidden className="size-4 motion-safe:animate-spin" />}
                  {confirmLabel}
                </Button>
              </>
            }
          >
            <AlertDialog.Description asChild>
              <div className={confirmTextClass}>{description}</div>
            </AlertDialog.Description>
            {failed && (
              <p role="alert" className="text-sm text-danger-text">
                Something went wrong. Try again.
              </p>
            )}
          </ConfirmPanel>
        </AlertDialog.Content>
      </AlertDialog.Portal>
    </AlertDialog.Root>
  );
}
