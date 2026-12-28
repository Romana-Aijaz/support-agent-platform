"use client";

import { useQuery, useQueryClient } from "@tanstack/react-query";
import { LoaderCircle } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { applyDecision, approvalQuery, decideApproval, refuseDecisions, useDecisionsRefused, type ApprovalDetail } from "@/api/approvals";
import { ApiFailure } from "@/api/client";
import { connectionsQuery, refreshAll } from "@/api/clients";
import type { components } from "@/api/schema";
import { sessionQuery } from "@/api/session";
import { now } from "@/lib/clock";
import { formatMoney } from "@/lib/format";
import { canDecide } from "@/lib/routes";
import { Button } from "../ui/button";
import { TextField } from "../ui/text-field";
import { useToast } from "../ui/toast";
import { statusAt } from "./approval-text";
import { OutcomeNotice } from "./outcome-notice";

type Connection = components["schemas"]["Connection"];

const canWrite = (c: Connection | undefined): boolean => c?.status === "connected" && c.access_level === "read_write";

/** What approving really does, from the client's own connections. Never promises more than they allow. */
function effectOf({ approval, ticket }: ApprovalDetail, connections: Connection[] | undefined): string {
  const refund = approval.type === "refund";
  const place = refund ? "store" : "email";
  if (!connections) return `If the ${place} connection can make changes, this runs immediately.`;
  const used = connections.find((c) => c.provider === (refund ? "shopify" : "gmail"));
  if (!canWrite(used)) {
    const why = used?.access_level === "read_only" ? "is read-only" : "is not working";
    return `The ${place} connection ${why}, so approving executes nothing. A person must ${refund ? "issue the refund in the store" : "send the reply from the inbox"}.`;
  }
  const sendsDraft = refund && ticket.draft && canWrite(connections.find((c) => c.provider === "gmail"));
  return `This runs immediately.${sendsDraft ? " The draft reply is then sent to the customer." : ""}`;
}

/**
 * Approve or deny, nothing else. Approving has a confirm step. After that, or when someone else was first,
 * it shows how the request ended. Give it a `key` with the approval's id.
 */
export function DecisionPanel({ detail, timezone }: { detail: ApprovalDetail; timezone: string }) {
  const { approval } = detail;
  const cache = useQueryClient();
  const toast = useToast();
  const role = useQuery(sessionQuery).data?.user.role;
  const refused = useDecisionsRefused();
  const connections = useQuery(connectionsQuery(approval.client.id)).data;
  const [note, setNote] = useState("");
  const [confirming, setConfirming] = useState(false);
  const [saving, setSaving] = useState<"approve" | "deny" | null>(null);
  const [failed, setFailed] = useState(false);
  const [tooLate, setTooLate] = useState(false);
  const busy = useRef(false); // Blocks a second click before the saving state has rendered.
  const moveFocus = useRef(false);
  const approveButton = useRef<HTMLButtonElement>(null);
  const cancelButton = useRef<HTMLButtonElement>(null);
  const outcome = useRef<HTMLDivElement>(null);

  const status = statusAt(approval, now());
  const waiting = status === "pending" && !tooLate;

  useEffect(() => {
    if (confirming) cancelButton.current?.focus();
  }, [confirming]);

  // The buttons are gone after a decision, so focus goes to the result.
  useEffect(() => {
    if (waiting || !moveFocus.current) return;
    moveFocus.current = false;
    outcome.current?.focus();
  }, [waiting]);

  const decide = async (decision: "approve" | "deny") => {
    if (busy.current) return;
    busy.current = true;
    setSaving(decision);
    setFailed(false);
    try {
      const decided = await decideApproval(approval.id, decision, note.trim());
      moveFocus.current = true;
      await applyDecision(cache, decided);
    } catch (error) {
      const code = error instanceof ApiFailure ? error.status : 0;
      if (code === 409) {
        // Someone was first, or it ended meanwhile. Load the real outcome before showing anything.
        await cache.refetchQueries({ queryKey: approvalQuery(approval.id).queryKey });
        moveFocus.current = true;
        setTooLate(true);
        refreshAll(cache);
      } else if (code === 403) {
        toast("danger", "You do not have permission to decide requests.");
        refuseDecisions(cache);
      } else if (code === 404) {
        toast("danger", "This request is no longer available to you.");
        refreshAll(cache, { session: true });
      } else if (code === 401) {
        refreshAll(cache, { session: true });
      } else setFailed(true);
    } finally {
      busy.current = false;
      setSaving(null);
    }
  };

  const cancel = () => {
    if (busy.current) return;
    setConfirming(false);
    approveButton.current?.focus();
  };

  if (!waiting) {
    return (
      <div ref={outcome} tabIndex={-1} role="status" className="space-y-3 rounded-lg">
        {tooLate && (
          <p className="text-sm">
            <strong className="font-semibold">{status === "approved" || status === "denied" ? "Already decided." : "No longer waiting."}</strong> Your choice was not applied.
            {status === "pending" && " Reload the page to see how this request ended."}
          </p>
        )}
        <OutcomeNotice approval={approval} timezone={timezone} />
      </div>
    );
  }

  if (refused || !role || !canDecide(role)) return <p className="text-sm text-muted">Waiting for someone who may approve or deny it.</p>;

  const what = approval.type === "refund" ? `refund of ${formatMoney(approval.amount_cents ?? 0)}` : "reply";
  const spinner = <LoaderCircle aria-hidden className="size-4 motion-safe:animate-spin" />;
  return (
    <div className="space-y-3.5">
      <TextField label="Reason (optional)" placeholder="Add a note for the audit log…" maxLength={500} value={note} onChange={(e) => setNote(e.target.value)} />
      <div className="grid grid-cols-2 gap-3.5">
        <Button ref={approveButton} aria-expanded={confirming} aria-disabled={saving !== null} onClick={() => !busy.current && setConfirming(true)}>
          Approve
        </Button>
        <Button variant="danger-outline" aria-disabled={saving !== null} aria-busy={saving === "deny"} onClick={() => void decide("deny")}>
          {saving === "deny" && spinner}
          Deny
        </Button>
      </div>
      {failed && (
        <p role="alert" className="text-sm text-danger-text">
          Your decision may not have been saved. Try again.
        </p>
      )}
      {confirming && (
        <div role="group" aria-labelledby="confirm-approve" aria-describedby="confirm-approve-text" className="rounded-lg border border-border bg-raised p-3" onKeyDown={(e) => e.key === "Escape" && cancel()}>
          <h3 id="confirm-approve" className="text-sm font-semibold">
            Confirm approval
          </h3>
          <p id="confirm-approve-text" className="mt-1 mb-3 text-sm text-muted wrap-anywhere">
            Approve the {what} to {approval.customer_name}? {effectOf(detail, connections)}
          </p>
          <div className="flex gap-2.5">
            <Button aria-disabled={saving !== null} aria-busy={saving === "approve"} onClick={() => void decide("approve")}>
              {saving === "approve" && spinner}
              Confirm approve
            </Button>
            <Button ref={cancelButton} variant="secondary" aria-disabled={saving !== null} onClick={cancel}>
              Cancel
            </Button>
          </div>
        </div>
      )}
    </div>
  );
}
