import { afterEach, describe, expect, it } from "vitest";
import { eventStatus } from "@/lib/event-status";
import { formatWait } from "@/lib/format";
import { safeArg } from "@/lib/redact";
import { runEvents } from "../src/mocks/selectors";
import { store } from "../src/mocks/store";

const admin = () => store.db.users.find((u) => u.id === "usr_alex")!;
const approval = (id: string) => store.db.approvals.find((a) => a.id === id)!;
/** Status of the last call to a tool in an approval's run, and of the approval event. */
function statuses(id: string) {
  const { run_id, type } = approval(id);
  const events = runEvents(store.db, run_id);
  const asked = events.find((e) => e.kind === "approval_requested")!;
  const call = events.findLast((e) => e.kind === "tool_call" && e.seq < asked.seq && e.tool === (type === "refund" ? "issue_refund" : "send_reply"))!;
  return [eventStatus(call, events), eventStatus(asked, events)];
}

afterEach(() => store.reset());

describe("event status", () => {
  it.each(["apr_900", "apr_901", "apr_902", "apr_904", "apr_905"])("%s is waiting, not completed", (id) => {
    expect(statuses(id)).toEqual(["approval_requested", "approval_requested"]);
  });

  it("follows the decision", () => {
    expect(statuses("apr_871")).toEqual(["denied", "sent_for_approval"]);
    expect(statuses("apr_880")).toEqual(["timed_out", "sent_for_approval"]);
    expect(statuses("apr_889")).toEqual(["approved", "sent_for_approval"]);
    store.decide(admin(), approval("apr_904"), "approve");
    expect(statuses("apr_904")).toEqual(["approved", "sent_for_approval"]);
    store.stopAgent(admin(), "cl_acme");
    expect(statuses("apr_905")).toEqual(["cancelled", "sent_for_approval"]);
  });

  it("shows blocked and failed calls as such, and leaves finished ones alone", () => {
    const run = (id: string) => runEvents(store.db, id);
    for (const call of store.db.events.filter((e) => e.kind === "tool_call")) {
      const events = run(call.run_id);
      const blocked = events.find((e) => e.seq === call.seq + 1)?.outcome === "blocked";
      if (blocked) expect(eventStatus(events.find((e) => e.id === call.id)!, events)).toBe("blocked");
      if (call.tool === "get_customer") expect(eventStatus(events.find((e) => e.id === call.id)!, events)).toBe("completed");
    }
    const failed = run(store.db.runs.find((r) => r.status === "failed")!.id);
    expect(eventStatus(failed.find((e) => e.kind === "tool_call")!, failed)).toBe("error");
  });
});

describe("second redaction", () => {
  it("hides token-like keys and values, and masks a raw email", () => {
    expect(safeArg("payment_token", "tok_1ABCxyz")).toBe("Hidden");
    expect(safeArg("CardNumber", 4242)).toBe("Hidden");
    expect(safeArg("reason", "charge pm_1ABCxyz again")).toBe("charge Hidden again");
    expect(safeArg("customer_email", "sarah.m@example.com")).toBe("s•••@example.com");
    expect(safeArg("customer_email", "s•••@example.com")).toBe("s•••@example.com");
    expect(safeArg("order_number", "ORD-8291")).toBe("ORD-8291");
    expect(safeArg("amount_cents", 25_000)).toBe(25_000);
  });
});

it("formats a wait", () => {
  const now = new Date("2026-12-28T15:24:30Z");
  expect(formatWait("2026-12-28T15:05:15Z", now)).toBe("19m");
  expect(formatWait("2026-12-28T13:19:00Z", now)).toBe("2h 5m");
});
