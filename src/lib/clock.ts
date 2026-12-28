let source: () => string | number = Date.now;

/** The current time. In mock mode this is the mock's fixed time, so "x min ago" matches the fixtures. */
export const now = (): Date => new Date(source());

/** Called by the mock API when it starts. */
export const setClock = (next: () => string | number): void => {
  source = next;
};
