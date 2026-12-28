"use client";

import { useQueryClient } from "@tanstack/react-query";
import { Octagon, ShieldAlert, ShieldCheck } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { ApiFailure } from "@/api/client";
import { applyClient, refreshAll, resumeAgent, type Client, type ClientOverview } from "@/api/clients";
import { cn } from "@/lib/cn";
import { now } from "@/lib/clock";
import { formatMoney, formatWhen } from "@/lib/format";
import { budgetLevel } from "../ui/budget-bar";
import { Button } from "../ui/button";
import { ConfirmDialog } from "../ui/confirm-dialog";
import { modeLabel } from "../ui/mode-chip";
import { ModeSwitch } from "../ui/mode-switch";
import { useToast } from "../ui/toast";
import { StopAgent, useGiveUp } from "./stop-agent";
import { useModeChange } from "./use-mode-change";

function guardStatus({ health, totals }: Client): { ok: boolean; text: string } {
  if (health === "stopped") return { ok: false, text: "Agent stopped" };
  if (health === "review_needed") return { ok: false, text: "Review needed. Check the connections, last run and log." };
  if (budgetLevel(totals.cost_cents, totals.budget_cents) === "reached") return { ok: false, text: "Monthly budget used up. New runs are refused." };
  return { ok: true, text: "All guarded actions within policy" };
}

/** Guard status for everyone. The controls are for people who may use them; the API enforces that too. */
export function ClientControls({ overview, canAct, timezone }: { overview: ClientOverview; canAct: boolean; timezone: string }) {
  const { client } = overview;
  const { id, name, mode, totals } = client;
  const stopped = client.stopped_at !== null;
  const cache = useQueryClient();
  const toast = useToast();
  const giveUp = useGiveUp();
  const [open, setOpen] = useState(false);
  const modeChange = useModeChange(client);
  const section = useRef<HTMLElement>(null);
  const moveFocus = useRef(false);

  // The button that opened the dialog is gone after a resume, so focus goes to this section instead.
  useEffect(() => {
    if (open || !moveFocus.current) return;
    moveFocus.current = false;
    section.current?.focus();
  }, [open, stopped]);

  const resume = async () => {
    try {
      const updated = await resumeAgent(id);
      moveFocus.current = true;
      await applyClient(cache, updated);
      toast("success", `Agent resumed for ${name}.`);
    } catch (error) {
      if (error instanceof ApiFailure && error.code === "not_stopped") {
        moveFocus.current = true;
        refreshAll(cache);
        toast("warning", `The agent for ${name} was already resumed.`);
      } else giveUp(error);
    }
  };

  const guard = guardStatus(client);
  const GuardIcon = guard.ok ? ShieldCheck : ShieldAlert;

  return (
    <section ref={section} tabIndex={-1} aria-label="Agent controls" className="mb-7 space-y-3.5 rounded-xl">
      {client.stopped_at && (
        <div className="flex items-center gap-4 rounded-xl border border-danger bg-danger/15 px-5 py-4">
          <Octagon aria-hidden className="size-6 shrink-0 text-danger" />
          <div className="flex-1">
            <h2 className="text-base font-semibold">Agent stopped</h2>
            <p className="text-sm">
              Stopped by {client.stopped_by?.name ?? "a team member"}, {formatWhen(client.stopped_at, timezone, now())}. No new actions until {canAct ? "you resume it" : "an admin resumes it"}.
            </p>
          </div>
          {canAct && <Button onClick={() => setOpen(true)}>Resume agent</Button>}
        </div>
      )}

      <div className="flex flex-wrap items-center gap-x-4 gap-y-3 rounded-xl border border-border bg-surface px-5 py-6">
        <span aria-hidden className={cn("flex size-9 shrink-0 items-center justify-center rounded-lg", guard.ok ? "bg-success text-canvas" : stopped ? "bg-danger-strong text-on-danger" : "bg-warning text-canvas")}>
          <GuardIcon className="size-5" />
        </span>
        <div className="min-w-64 flex-1">
          <p className="text-sm font-semibold">Guard status: {guard.text}</p>
          <p className="mt-0.5 text-sm text-muted">
            Refund limit: {formatMoney(overview.refund_approval_threshold_cents, { hideZeroCents: true })} • Monthly budget: {formatMoney(totals.budget_cents, { hideZeroCents: true })}
          </p>
        </div>
        {canAct && (
          <div className="flex flex-wrap items-center gap-3">
            <span aria-hidden className="text-sm text-muted">
              Mode:
            </span>
            <ModeSwitch mode={mode} busy={modeChange.saving} onSelect={(next) => void modeChange.select(next)} />
            <StopAgent client={client} focusAfter={section} />
          </div>
        )}
      </div>

      <ConfirmDialog
        open={open}
        onOpenChange={setOpen}
        title={`Resume agent for ${name}?`}
        description={
          <>
            <p>The agent can start new runs again, in {modeLabel(mode)} mode.</p>
            <p className="mt-2">Cancelled approvals and stopped runs do not come back.</p>
          </>
        }
        confirmLabel="Resume agent"
        onConfirm={resume}
      />
      {modeChange.dialog}
    </section>
  );
}
