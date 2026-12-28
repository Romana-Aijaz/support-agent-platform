import type { Metadata } from "next";
import { PoliciesScreen } from "@/components/policies/policies-screen";

export const metadata: Metadata = { title: "Policies & Rules" };

export default function Page() {
  return <PoliciesScreen />;
}
