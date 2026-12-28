import type { Metadata } from "next";
import { RunScreen } from "@/components/runs/run-screen";

export const metadata: Metadata = { title: "Agent run" };

export default function Page() {
  return <RunScreen />;
}
