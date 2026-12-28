import { Button } from "../ui/button";
import { ErrorBanner } from "../ui/error-banner";

export function LoadError({ children, busy, onRetry }: { children: string; busy: boolean; onRetry: () => void }) {
  return (
    <ErrorBanner
      action={
        <Button variant="secondary" aria-disabled={busy} onClick={() => !busy && onRetry()}>
          Try again
        </Button>
      }
    >
      {children}
    </ErrorBanner>
  );
}
