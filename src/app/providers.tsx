"use client";

import { QueryClientProvider } from "@tanstack/react-query";
import { useEffect, useState, type ReactNode } from "react";
import { createQueryClient } from "@/api/session";
import { ErrorBanner } from "@/components/ui/error-banner";
import { ToastProvider } from "@/components/ui/toast";
import { MOCKING } from "@/lib/mocking";

/** In mock mode, waits for the mock API so no request can slip past it. */
export function Providers({ children }: { children: ReactNode }) {
  const [client] = useState(createQueryClient);
  const [mock, setMock] = useState<"starting" | "ready" | "failed">(MOCKING ? "starting" : "ready");

  useEffect(() => {
    // Written out in full so the bundler can drop this branch, both on the server and in a real build.
    if (typeof window !== "undefined" && process.env.NEXT_PUBLIC_API_MOCKING === "on") {
      import("@/mocks/browser")
        .then((m) => m.startMockApi())
        .then(
          () => setMock("ready"),
          () => setMock("failed"),
        );
    }
  }, []);

  if (mock === "failed") return <ErrorBanner>The mock API could not start. Service workers need localhost or HTTPS.</ErrorBanner>;
  return (
    <QueryClientProvider client={client}>
      <ToastProvider>{mock === "ready" && children}</ToastProvider>
    </QueryClientProvider>
  );
}
