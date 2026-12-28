"use client";

import { useQueryClient } from "@tanstack/react-query";
import { useEffect, useRef, useState, type RefObject } from "react";
import { ApiFailure } from "@/api/client";
import { applyClient, refreshAll, stopAgent, type Client } from "@/api/clients";
import { formatQuantity } from "@/lib/format";
import { Button } from "../ui/button";
import { ConfirmDialog } from "../ui/confirm-dialog";
import { useToast } from "../ui/toast";

/** Handles the answers where trying again cannot help. Anything else is thrown for the caller to show. */
export function useGiveUp(): (error: unknown) => void {
  const cache = useQueryClient();
  const toast = useToast();
  return (error) => {
    if (!(error instanceof ApiFailure) || ![401, 403, 404].includes(error.status)) throw error;
    // The role, the assignment or the session has changed. Load them again, so the controls match.
    refreshAll(cache, { session: true });
    if (error.status === 403) toast("danger", "You do not have permission to do this.");
    if (error.status === 404) toast("danger", "This client is no longer available to you.");
  };
}

/** The Stop agent button and its confirm step. Shows no button while the agent is stopped. For admins only. */
export function StopAgent({ client, focusAfter }: { client: Client; focusAfter: RefObject<HTMLElement | null> }) {
  const { id, name } = client;
  const stopped = client.stopped_at !== null;
  const pending = client.totals.pending_approvals;
  const cache = useQueryClient();
  const toast = useToast();
  const giveUp = useGiveUp();
  const [open, setOpen] = useState(false);
  const moveFocus = useRef(false);

  // The button is gone after stopping, so focus goes to the place the page chose.
  useEffect(() => {
    if (open || !moveFocus.current) return;
    moveFocus.current = false;
    focusAfter.current?.focus();
  }, [open, stopped, focusAfter]);

  const stop = async () => {
    try {
      const result = await stopAgent(id);
      moveFocus.current = true;
      await applyClient(cache, result.client);
      const cancelled = result.cancelled_approval_ids.length;
      toast("success", `Agent stopped for ${name}.${cancelled ? ` ${formatQuantity(cancelled, "waiting approval")} cancelled.` : ""}`);
    } catch (error) {
      giveUp(error);
    }
  };

  return (
    <>
      {!stopped && (
        <Button variant="danger" onClick={() => setOpen(true)}>
          Stop agent
        </Button>
      )}
      <ConfirmDialog
        open={open}
        onOpenChange={setOpen}
        destructive
        title={`Stop agent for ${name}?`}
        description={
          <>
            <p>This halts active runs for {name} and blocks all new actions until an admin resumes it.</p>
            {pending > 0 && <p className="mt-2">{formatQuantity(pending, "waiting approval")} will be cancelled, not denied.</p>}
          </>
        }
        confirmLabel="Stop agent"
        onConfirm={stop}
      />
    </>
  );
}
