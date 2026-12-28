import type { Metadata } from "next";
import { PlaceholderPage } from "@/components/placeholder-page";

export const metadata: Metadata = { title: "Activity Logs" };

export default function Page() {
  return <PlaceholderPage path="/activity-logs" />;
}
