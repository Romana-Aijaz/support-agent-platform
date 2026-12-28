import type { Metadata } from "next";
import { PlaceholderPage } from "@/components/placeholder-page";

export const metadata: Metadata = { title: "Agent settings" };

export default function Page() {
  return <PlaceholderPage path="/agent-settings" />;
}
