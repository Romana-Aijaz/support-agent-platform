import { setupWorker } from "msw/browser";
import { setClock } from "../lib/clock";
import { handlers } from "./handlers";
import { store } from "./store";

/**
 * Mock only. A page load restarts the mock, so the signed-in user's id is kept for this tab.
 * The real backend uses an HttpOnly session cookie and the frontend stores nothing.
 */
const KEY = "mock-user-id";

let started: Promise<unknown> | undefined;

export function startMockApi(): Promise<unknown> {
  started ??= (() => {
    setClock(() => store.now());
    store.userId = sessionStorage.getItem(KEY);
    store.onUserChange = (id) => (id ? sessionStorage.setItem(KEY, id) : sessionStorage.removeItem(KEY));
    // Quiet, because MSW otherwise prints request bodies, and the sign-in body holds the password.
    return setupWorker(...handlers).start({ quiet: true, onUnhandledFrame: "bypass" });
  })();
  return started;
}
