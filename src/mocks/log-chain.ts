import type { components } from "../api/schema";

type S = components["schemas"];

export interface LogEventRow {
  id: string;
  seq: number;
  run_id: string;
  client_id: string;
  kind: S["LogEventKind"];
  outcome: S["LogOutcome"];
  tool: string | null;
  rule_id: S["RuleId"] | null;
  summary: string;
  args: Record<string, string | number | boolean>;
  /** Running totals for the run, up to and including this record. */
  spend_so_far_cents: number;
  tokens_so_far: number;
  created_at: string;
  hash: string;
  prev_hash: string | null;
}

export type EventContent = Omit<LogEventRow, "hash" | "prev_hash">;

/** Mock-only checksum (FNV-1a), NOT cryptographic. The real chain comes from the Seatbelt SDK. */
function checksum(text: string): string {
  let out = "";
  for (let lane = 0; lane < 4; lane++) {
    let h = 0x811c9dc5 ^ lane;
    for (let i = 0; i < text.length; i++) {
      h = Math.imul(h ^ text.charCodeAt(i), 0x01000193);
    }
    out += (h >>> 0).toString(16).padStart(8, "0");
  }
  return out;
}

export function hashEvent(e: EventContent, prevHash: string | null): string {
  return checksum(
    JSON.stringify([prevHash, e.seq, e.run_id, e.kind, e.outcome, e.tool, e.rule_id, e.summary, e.args, e.spend_so_far_cents, e.tokens_so_far, e.created_at]),
  );
}

/** Returns the seq of the first record that does not match the chain or checkpoint, or null when intact. */
export function firstBrokenSeq(
  events: LogEventRow[],
  checkpoint: { head_hash: string | null; record_count: number },
): number | null {
  let prev: string | null = null;
  for (const [i, e] of events.entries()) {
    if (e.seq !== i + 1 || e.prev_hash !== prev || e.hash !== hashEvent(e, prev)) return i + 1;
    prev = e.hash;
  }
  if (events.length < checkpoint.record_count) return events.length + 1;
  if (events.length > checkpoint.record_count) return checkpoint.record_count + 1;
  return prev === checkpoint.head_hash ? null : Math.max(events.length, 1);
}
