import type { Metadata } from "next";
import { AgentSettingsScreen } from "@/components/policies/agent-settings-screen";

export const metadata: Metadata = { title: "Agent settings" };

export default function Page() {
  return <AgentSettingsScreen />;
}
