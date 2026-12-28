import { QueryClientProvider } from "@tanstack/react-query";
import { render, screen } from "@testing-library/react";
import type { ReactNode } from "react";
import { createQueryClient, setSession, signIn } from "@/api/session";
import { AppShell } from "@/components/shell/app-shell";
import { ToastProvider } from "@/components/ui/toast";
import { MOCK_PASSWORD } from "../src/mocks/fixtures";
import { store } from "../src/mocks/store";
import type { Person } from "./api";

/** Renders a page inside the shell, signed in. */
export async function showPage(page: ReactNode, person: Person = "alex") {
  const cache = createQueryClient();
  setSession(cache, await signIn(`${person}@northstar.agency`, MOCK_PASSWORD));
  render(
    <QueryClientProvider client={cache}>
      <ToastProvider>
        <AppShell>{page}</AppShell>
      </ToastProvider>
    </QueryClientProvider>,
  );
  return cache;
}

export const settingsOf = (clientId: string) => store.db.policies.find((p) => p.client_id === clientId)!.settings;
export const policyAudits = () => store.db.auditEvents.filter((a) => a.action === "policy_updated");
export const button = (name: string | RegExp) => screen.getByRole("button", { name });
export const input = (name: string | RegExp) => screen.getByLabelText<HTMLInputElement>(name);
