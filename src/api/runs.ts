import { queryOptions } from "@tanstack/react-query";
import { api, ApiFailure, unwrap } from "./client";
import type { components } from "./schema";

export type Run = components["schemas"]["Run"];
export type LogEvent = components["schemas"]["LogEvent"];
export interface RunDetail {
  run: Run;
  /** The run's full log, oldest first. */
  events: LogEvent[];
}

export const isActive = ({ status }: Run): boolean => ["queued", "running", "waiting_approval"].includes(status);

export const runQuery = (id: string) =>
  queryOptions({
    queryKey: ["run", id],
    queryFn: async (): Promise<RunDetail> => {
      const params = { path: { run_id: id } };
      // One after the other: once the run says it is finished, the events asked for next are complete.
      const run = await unwrap(api.GET("/runs/{run_id}", { params }));
      const { items } = await unwrap(api.GET("/runs/{run_id}/events", { params }));
      return { run, events: items.sort((a, b) => a.seq - b.seq) };
    },
  });

/** Asks again every 2 seconds until the run is over, or until the API says this person may not see it. */
export const pollWhileActive = ({ state: { data, error } }: { state: { data: RunDetail | undefined; error: unknown } }): number | false =>
  data && isActive(data.run) && !(error instanceof ApiFailure && error.status < 500) ? 2000 : false;
