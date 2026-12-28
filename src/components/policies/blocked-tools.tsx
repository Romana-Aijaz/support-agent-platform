"use client";

import { Lock, Plus, X } from "lucide-react";
import { useRef } from "react";
import { TOOL_LABELS, type AgentToolName } from "@/lib/policy-form";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "../ui/dropdown-menu";

const CHIP = "inline-flex h-8 items-center gap-1.5 rounded-md border border-border bg-canvas px-2.5 text-sm";

interface Props {
  blocked: AgentToolName[];
  /** Names on the list that are not agent tools. Shown, never edited. */
  others: string[];
  error?: string | undefined;
  onChange: (blocked: AgentToolName[]) => void;
}

/** Only the agent's own tools can be added. A disabled fieldset around it makes it read-only. */
export function BlockedTools({ blocked, others, error, onChange }: Props) {
  const group = useRef<HTMLDivElement>(null);
  const all = Object.keys(TOOL_LABELS) as AgentToolName[];
  const free = all.filter((t) => !blocked.includes(t));
  // Always in the same order, so adding a tool back is not a change.
  const set = (next: AgentToolName[]) => onChange(all.filter((t) => next.includes(t)));
  return (
    <div className="space-y-4 text-sm">
      <div ref={group} tabIndex={-1} role="group" aria-label="Blocked agent tools" className="rounded-md">
        <p className="mb-2.5">Never allow the agent to run:</p>
        <div className="flex flex-wrap items-center gap-2.5">
          {blocked.length === 0 && <span className="text-muted">None of the agent&apos;s tools</span>}
          {blocked.map((t) => (
            <span key={t} className={CHIP}>
              <code>{t}</code>
              <button
                type="button"
                aria-label={`Stop blocking ${t}`}
                onClick={() => {
                  set(blocked.filter((b) => b !== t));
                  group.current?.focus(); // The button that was pressed is gone.
                }}
                className="cursor-pointer rounded-sm text-muted hover:text-fg disabled:cursor-not-allowed"
              >
                <X aria-hidden className="size-3.5" />
              </button>
            </span>
          ))}
          {free.length > 0 && (
            <DropdownMenu>
              <DropdownMenuTrigger className="inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-md px-2 font-medium text-primary hover:underline disabled:cursor-not-allowed disabled:text-muted disabled:no-underline">
                <Plus aria-hidden className="size-4" />
                Add tool
              </DropdownMenuTrigger>
              <DropdownMenuContent align="start" className="w-auto">
                {free.map((t) => (
                  <DropdownMenuItem key={t} onSelect={() => set([...blocked, t])}>
                    <code>{t}</code>
                  </DropdownMenuItem>
                ))}
              </DropdownMenuContent>
            </DropdownMenu>
          )}
        </div>
        {error && (
          <p role="alert" className="mt-1.5 text-danger-text">
            {error}
          </p>
        )}
      </div>
      {others.length > 0 && (
        <div role="group" aria-label="Also blocked, not agent tools">
          <p className="mb-2.5 text-muted">Also blocked, not agent tools:</p>
          <div className="flex flex-wrap gap-2.5">
            {others.map((t) => (
              <span key={t} className={`${CHIP} text-muted`}>
                <Lock aria-hidden className="size-3.5" />
                <code className="wrap-anywhere">{t}</code>
              </span>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
