import { Mail, RefreshCw, type LucideIcon } from "lucide-react";
import type { Approval, ApprovalStatus, ApprovalType } from "@/api/approvals";
import type { Status } from "../ui/status-chip";

export const TYPES: Record<ApprovalType, { label: string; icon: LucideIcon }> = {
  refund: { label: "Refund", icon: RefreshCw },
  reply: { label: "Reply", icon: Mail },
};

export const CHIP: Record<ApprovalStatus, Status> = { pending: "waiting", approved: "approved", denied: "denied", timed_out: "timed_out", cancelled: "cancelled" };

/** An unanswered request is over at its deadline, also when the API has not said so yet. */
export const statusAt = ({ status, expires_at }: Approval, now: Date): ApprovalStatus => (status === "pending" && Date.parse(expires_at) <= now.getTime() ? "timed_out" : status);

export const timeoutMinutes = ({ requested_at, expires_at }: Approval): number => Math.round((Date.parse(expires_at) - Date.parse(requested_at)) / 60_000);

export type Tab = "waiting" | "decided" | "timed_out";
export const TAB_STATUSES: Record<Tab, ApprovalStatus[]> = { waiting: ["pending"], decided: ["approved", "denied", "cancelled"], timed_out: ["timed_out"] };

export const tabsWith = (waiting: number | undefined): { value: Tab; label: string }[] => [
  { value: "waiting", label: waiting === undefined ? "Waiting" : `Waiting (${waiting})` },
  { value: "decided", label: "Decided" },
  { value: "timed_out", label: "Timed out" },
];

export const EMPTY: Record<Tab, { title: string; text: string }> = {
  waiting: { title: "Nothing waiting", text: "The agent is working within its rules." },
  decided: { title: "No decisions yet", text: "Approved, denied and cancelled requests appear here." },
  timed_out: { title: "Nothing timed out", text: "Requests that nobody answered in time appear here." },
};
