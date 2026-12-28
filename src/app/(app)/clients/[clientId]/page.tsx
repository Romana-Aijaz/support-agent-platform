import type { Metadata } from "next";
import { PlaceholderPage } from "@/components/placeholder-page";

export const metadata: Metadata = { title: "Client overview" };

export default function Page() {
  return <PlaceholderPage path="/clients" title="Client overview" />;
}
