"use client";

import { useSearchParams } from "next/navigation";
import { useClientScope } from "@/lib/use-client-scope";
import { AllApprovals } from "./all-approvals";
import { ClientQueue } from "./client-queue";

/** Every client's requests, or one client's queue with ?client_id=. The key starts afresh for another client or request. */
export function ApprovalsScreen() {
  const clientId = useClientScope();
  const approvalId = useSearchParams().get("approval_id");
  return !clientId ? <AllApprovals /> : <ClientQueue key={`${clientId}/${approvalId}`} clientId={clientId} firstApprovalId={approvalId} />;
}
