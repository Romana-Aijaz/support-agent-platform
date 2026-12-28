import type { ReactNode } from "react";
import type { components } from "@/api/schema";
import { formatMoney } from "@/lib/format";
import { safeArg } from "@/lib/redact";

type Args = components["schemas"]["LogEvent"]["args"];

const ARG_LABELS: Record<string, string> = { order_number: "Order", ticket_number: "Ticket", amount_cents: "Amount", customer_email: "Customer email", currency: "Currency", confidence_percent: "Confidence" };

function argText(key: string, value: string | number | boolean): string {
  const safe = safeArg(key, value);
  if (typeof safe === "number" && key.endsWith("_cents")) return formatMoney(safe);
  if (typeof safe === "number" && key.endsWith("_percent")) return `${safe}%`;
  return String(safe);
}

export const DETAIL_LIST = "grid grid-cols-[auto_1fr] gap-x-6 gap-y-1";

export function Detail({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="contents">
      <dt className="text-muted">{label}</dt>
      <dd className="wrap-anywhere">{children}</dd>
    </div>
  );
}

/** Rows for a definition list. Values are redacted once more, and always plain text. */
export const ArgDetails = ({ args }: { args: Args }) =>
  Object.entries(args).map(([key, value]) => (
    <Detail key={key} label={ARG_LABELS[key] ?? key.replaceAll("_", " ")}>
      {argText(key, value)}
    </Detail>
  ));
