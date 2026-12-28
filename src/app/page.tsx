import { redirect } from "next/navigation";
import { HOME } from "@/lib/return-to";

export default function Home() {
  redirect(HOME);
}
