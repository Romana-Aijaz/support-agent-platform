import { useQuery } from "@tanstack/react-query";
import { usePathname, useSearchParams } from "next/navigation";
import { runQuery } from "@/api/runs";
import { sessionQuery } from "@/api/session";
import { clientIdIn, findRoute, runIdIn } from "./routes";

/** Pages that are about one client when the URL has ?client_id=. */
const FILTERED = ["/approvals", "/policies", "/agent-settings"];

/**
 * The one client this page is about, or null. The shell then counts that client only, never the whole agency.
 * Undefined on a run's page until the run has loaded: it is about one client, but not yet known which.
 */
export function useClientScope(): string | null | undefined {
  const pathname = usePathname();
  const filter = useSearchParams().get("client_id");
  const runId = runIdIn(pathname);
  const session = useQuery(sessionQuery).data;
  const run = useQuery({ ...runQuery(runId ?? ""), enabled: !!session && runId !== null }).data?.run;
  if (runId !== null) return run?.client.id;
  return clientIdIn(pathname) ?? (filter && FILTERED.includes(findRoute(pathname)?.path ?? "") ? filter : null);
}
