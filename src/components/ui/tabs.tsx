"use client";

import { Tabs as Radix } from "radix-ui";
import type { ReactNode } from "react";

interface Props<T extends string> {
  /** Says what the tabs switch, for assistive technology. */
  label: string;
  tabs: readonly { value: T; label: string }[];
  value: T;
  onChange: (value: T) => void;
  /** The content of the open tab. */
  children: ReactNode;
}

export function Tabs<T extends string>({ label, tabs, value, onChange, children }: Props<T>) {
  return (
    <Radix.Root value={value} onValueChange={(next) => onChange(next as T)}>
      <Radix.List aria-label={label} className="flex border-b border-border">
        {tabs.map((t) => (
          <Radix.Trigger
            key={t.value}
            value={t.value}
            className="-mb-px cursor-pointer border-b-2 border-transparent px-3.5 py-2.5 text-sm font-medium whitespace-nowrap text-muted hover:text-fg data-[state=active]:border-primary data-[state=active]:text-fg"
          >
            {t.label}
          </Radix.Trigger>
        ))}
      </Radix.List>
      {/* One panel per tab, so every tab controls something that exists. Only the open one has content. */}
      {tabs.map((t) => (
        <Radix.Content key={t.value} value={t.value} forceMount hidden={t.value !== value} tabIndex={-1}>
          {t.value === value && children}
        </Radix.Content>
      ))}
    </Radix.Root>
  );
}
