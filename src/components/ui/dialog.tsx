"use client";

import { Dialog as Radix } from "radix-ui";
import type { ReactNode } from "react";
import { Button } from "./button";

interface Props {
  /** The button that opens the dialog. Focus returns to it on close. */
  trigger: ReactNode;
  title: string;
  children: ReactNode;
}

/** For information. Use ConfirmDialog when the user has to decide something. */
export function Dialog({ trigger, title, children }: Props) {
  return (
    <Radix.Root>
      <Radix.Trigger asChild>{trigger}</Radix.Trigger>
      <Radix.Portal>
        <Radix.Overlay className="fixed inset-0 z-50 bg-canvas/80" />
        <Radix.Content className="fixed top-1/2 left-1/2 z-50 w-[calc(100%-2rem)] max-w-md -translate-x-1/2 -translate-y-1/2 rounded-xl border border-border bg-surface p-5">
          <Radix.Title className="text-base font-semibold">{title}</Radix.Title>
          <Radix.Description asChild>
            <div className="mt-2 text-sm text-muted">{children}</div>
          </Radix.Description>
          <div className="mt-8 flex justify-end">
            <Radix.Close asChild>
              <Button variant="secondary">Close</Button>
            </Radix.Close>
          </div>
        </Radix.Content>
      </Radix.Portal>
    </Radix.Root>
  );
}
