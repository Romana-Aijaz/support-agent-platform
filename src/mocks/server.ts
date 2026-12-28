import { setupServer } from "msw/node";
import { handlers } from "./handlers";

/** For Vitest. The app uses browser.ts. */
export const server = setupServer(...handlers);
