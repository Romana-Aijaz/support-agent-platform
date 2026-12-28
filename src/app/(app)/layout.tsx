import { Suspense, type ReactNode } from "react";
import { AppShell } from "@/components/shell/app-shell";
import { SkeletonCard } from "@/components/ui/skeleton";

/** The outer boundary is for the shell, which reads the client filter from the URL. */
export default function AppLayout({ children }: { children: ReactNode }) {
  return (
    <Suspense
      fallback={
        <main className="mx-auto max-w-login px-4 py-16">
          <SkeletonCard label="Loading your workspace" />
        </main>
      }
    >
      <AppShell>
        <Suspense>{children}</Suspense>
      </AppShell>
    </Suspense>
  );
}
