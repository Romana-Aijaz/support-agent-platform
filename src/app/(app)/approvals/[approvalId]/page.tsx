import type { Metadata } from "next";
import { ApprovalScreen } from "@/components/approvals/approval-screen";

export const metadata: Metadata = { title: "Approval request" };

export default function Page() {
  return <ApprovalScreen />;
}
