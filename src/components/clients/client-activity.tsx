"use client";

import { useQuery } from "@tanstack/react-query";
import { Activity, ArrowRight } from "lucide-react";
import Link from "next/link";
import { lastRunQuery, type Client } from "@/api/clients";
import type { components } from "@/api/schema";
import { now } from "@/lib/clock";
import { formatAgo } from "@/lib/format";
import { runPath } from "@/lib/routes";
import { EventList } from "../events/event-list";
import { EmptyState } from "../ui/empty-state";
import { statusLabel } from "../ui/status-chip";

type LogEvent = components["schemas"]["LogEvent"];

const MAX_EVENTS = 5;

function LastRun({ client }: { client: Client }) {
  const { data: run } = useQuery({ ...lastRunQuery(client.id, client.last_run_at), enabled: client.last_run_at !== null });
  return (
    <div role="group" aria-label="Last run" className="mt-4 border-t border-border pt-4 text-sm">
      <p className="text-muted">Last run</p>
      {/* The time is part of the overview, so it still shows if the run itself cannot be loaded. */}
      <p>
        {run && (
          <>
            <Link href={runPath(run.id)} className="rounded-md font-medium text-primary hover:underline">
              {run.number}
            </Link>
            {` • ${statusLabel(run.status)} • `}
          </>
        )}
        {client.last_run_at ? formatAgo(client.last_run_at, now()) : "No runs yet"}
      </p>
    </div>
  );
}

export function ClientActivity({ client, events, timezone }: { client: Client; events: LogEvent[]; timezone: string }) {
  const shown = events.slice(0, MAX_EVENTS);
  return (
    <section aria-labelledby="activity" className="min-w-0 rounded-xl border border-border bg-surface p-5">
      <h2 id="activity" className="mb-4 text-base font-semibold">
        Recent agent activity
      </h2>
      {shown.length === 0 ? (
        <EmptyState compact icon={Activity} title="No activity yet">
          What the agent does appears here.
        </EmptyState>
      ) : (
        <EventList showRun events={shown} known={events} timezone={timezone} />
      )}
      <LastRun client={client} />
      <Link href={`/activity-logs?client_id=${encodeURIComponent(client.id)}`} className="mt-3 inline-flex items-center gap-1 rounded-md text-sm font-medium text-primary hover:underline">
        View tamper-evident log
        <ArrowRight aria-hidden className="size-4" />
      </Link>
    </section>
  );
}
