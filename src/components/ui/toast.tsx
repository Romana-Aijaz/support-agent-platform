"use client";

import { CircleCheck, ShieldAlert, TriangleAlert, X } from "lucide-react";
import { Toast } from "radix-ui";
import { createContext, useCallback, useContext, useRef, useState, type ReactNode } from "react";
import { cn } from "@/lib/cn";

const TONES = {
  success: { icon: CircleCheck, prefix: "Success: ", border: "border-l-success", iconStyle: "fill-success text-surface", duration: 6_000 },
  warning: { icon: TriangleAlert, prefix: "Warning: ", border: "border-l-warning", iconStyle: "fill-warning text-surface", duration: 10_000 },
  danger: { icon: ShieldAlert, prefix: "Alert: ", border: "border-l-danger", iconStyle: "text-danger", duration: 10_000 },
};

export type ToastTone = keyof typeof TONES;

/** The look of a toast on its own, so /design can show it without firing one. */
export function ToastCard({ tone, children, action }: { tone: ToastTone; children: ReactNode; action?: ReactNode }) {
  const { icon: Icon, prefix, border, iconStyle } = TONES[tone];
  return (
    <div className={cn("flex min-h-8.5 items-center gap-2 rounded-lg border border-l-4 border-border bg-surface px-2.5 py-1.5 text-sm", border)}>
      <Icon aria-hidden className={cn("size-4.5 shrink-0", iconStyle)} />
      <div className="flex-1">
        <span className="sr-only">{prefix}</span>
        {children}
      </div>
      {action}
    </div>
  );
}

const ToastContext = createContext<((tone: ToastTone, message: string) => void) | null>(null);

/** Returns `toast(tone, message)`. */
export function useToast() {
  const toast = useContext(ToastContext);
  if (!toast) throw new Error("useToast needs a ToastProvider above it.");
  return toast;
}

/** Toasts pause while hovered or focused. F8 moves focus to them. */
export function ToastProvider({ children }: { children: ReactNode }) {
  const [toasts, setToasts] = useState<{ id: number; tone: ToastTone; message: string }[]>([]);
  const nextId = useRef(0);
  const toast = useCallback((tone: ToastTone, message: string) => {
    const id = nextId.current++;
    setToasts((all) => [...all, { id, tone, message }]);
  }, []);

  return (
    <ToastContext value={toast}>
      <Toast.Provider swipeDirection="right">
        {children}
        {toasts.map(({ id, tone, message }) => (
          <Toast.Root
            key={id}
            type={tone === "danger" ? "foreground" : "background"}
            duration={TONES[tone].duration}
            onOpenChange={(open) => !open && setToasts((all) => all.filter((t) => t.id !== id))}
          >
            <ToastCard
              tone={tone}
              action={
                <Toast.Close aria-label="Dismiss" className="cursor-pointer rounded-md p-1 text-muted hover:text-fg">
                  <X aria-hidden className="size-4" />
                </Toast.Close>
              }
            >
              <Toast.Description asChild>
                <span>{message}</span>
              </Toast.Description>
            </ToastCard>
          </Toast.Root>
        ))}
        <Toast.Viewport className="fixed right-4 bottom-4 z-50 flex w-96 max-w-[calc(100%-2rem)] flex-col gap-2" />
      </Toast.Provider>
    </ToastContext>
  );
}
