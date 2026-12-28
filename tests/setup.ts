import { afterAll, afterEach, beforeAll } from "vitest";
import { server } from "../src/mocks/server";
import { store } from "../src/mocks/store";

beforeAll(() => server.listen({ onUnhandledFrame: "error" }));
afterEach(() => store.reset());
afterAll(() => server.close());
