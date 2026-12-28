import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { MOCKING } from "./mocking";

type ForcedState = "loading" | "error" | "empty";

/** In mock mode, ?state=loading and ?state=error show those states, and ?state=empty where a screen asks for it. `clear` goes back to the real one. */
export function useForcedState({ empty = false } = {}): { forced: ForcedState | null; clear: () => void } {
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();
  const state = params.get("state");
  return {
    forced: MOCKING && (state === "loading" || state === "error" || (empty && state === "empty")) ? state : null,
    clear: () => {
      const rest = new URLSearchParams(params);
      rest.delete("state");
      router.replace(rest.size ? `${pathname}?${rest}` : pathname);
    },
  };
}
