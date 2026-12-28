import type { Metadata } from "next";
import { ClientOverviewScreen } from "@/components/clients/client-overview-screen";

export const metadata: Metadata = { title: "Client overview" };

export default function Page() {
  return <ClientOverviewScreen />;
}
