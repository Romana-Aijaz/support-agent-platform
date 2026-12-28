import { ShieldCheck } from "lucide-react";

export const Logo = ({ large = false }: { large?: boolean }) => (
  <div className="flex items-center gap-3 whitespace-nowrap">
    <ShieldCheck aria-hidden className="size-7 text-primary" />
    <span className={large ? "text-lg font-bold" : "text-base font-bold"}>AGENT SEATBELT</span>
  </div>
);
