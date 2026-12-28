import type { Metadata } from "next";
import { ClientsScreen } from "@/components/clients/clients-screen";

export const metadata: Metadata = { title: "Client Workspaces" };

export default function Page() {
  return <ClientsScreen />;
}
