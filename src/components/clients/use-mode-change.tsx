"use client";

import { useQueryClient } from "@tanstack/react-query";
import { useState, type ReactNode } from "react";
import { ApiFailure } from "@/api/client";
import { applyClient, refreshAll, setClientMode, type Client } from "@/api/clients";
import { ConfirmDialog } from "../ui/confirm-dialog";
import { isLooser, modeLabel, type Mode } from "../ui/mode-chip";
import { useToast } from "../ui/toast";
import { useGiveUp } from "./stop-agent";

/** What the agent does in each mode. Keep it in line with "Mode behavior" in PLAN.md. */
export const MODE_EFFECT: Record<Mode, string> = {
  suggest_only: "The agent will only draft replies. A person sends every reply, and the agent issues no refunds.",
  auto_with_approval: "Every reply and every refund will wait for approval, whatever the rules in Policies & Rules allow.",
  auto: "Replies will wait only when the send rule in Policies & Rules asks for approval. The agent will issue refunds up to the refund approval limit without waiting for a person. Refunds over the limit still wait for approval.",
};

/** A stricter mode is one click. A looser one opens the confirm step. Render `dialog` somewhere on the page. */
export function useModeChange({ id, name, mode }: Client): { select: (next: Mode) => Promise<void>; saving: boolean; dialog: ReactNode } {
  const cache = useQueryClient();
  const toast = useToast();
  const giveUp = useGiveUp();
  // Stays after closing, so the dialog's text does not change on the way out.
  const [asked, setAsked] = useState<{ mode: Mode; changedElsewhere: boolean } | null>(null);
  const [open, setOpen] = useState(false);
  const [saving, setSaving] = useState(false);

  const ask = (next: Mode, changedElsewhere: boolean) => {
    setAsked({ mode: next, changedElsewhere });
    setOpen(true);
  };

  const switchMode = async (next: Mode, confirm: boolean) => {
    try {
      await applyClient(cache, await setClientMode(id, next, confirm));
      toast("success", `${name} is now in ${modeLabel(next)} mode.`);
    } catch (error) {
      giveUp(error);
    }
  };

  const select = async (next: Mode) => {
    if (isLooser(next, mode)) return ask(next, false);
    setSaving(true);
    try {
      await switchMode(next, false);
    } catch (error) {
      if (error instanceof ApiFailure && error.code === "confirmation_required") {
        // Someone made the mode stricter after this page loaded, so this is a looser mode after all.
        refreshAll(cache);
        ask(next, true);
      } else toast("danger", "Could not change the mode. Try again.");
    } finally {
      setSaving(false);
    }
  };

  const dialog = asked && (
    <ConfirmDialog
      open={open}
      onOpenChange={setOpen}
      title={`Switch ${name} to ${modeLabel(asked.mode)}?`}
      description={
        <>
          {asked.changedElsewhere && <p className="mb-2">Someone changed the mode after you opened this page. This switch would now make it less strict.</p>}
          <p>{MODE_EFFECT[asked.mode]}</p>
        </>
      }
      confirmLabel={`Switch to ${modeLabel(asked.mode)}`}
      onConfirm={() => switchMode(asked.mode, true)}
    />
  );
  return { select, saving, dialog };
}
