export const HOME = "/overview";
const ORIGIN = "http://app.invalid";

/** Where to go after sign-in. Only a path inside this app is accepted, so a crafted link cannot send users elsewhere. */
export function safeReturnPath(next: string | null): string {
  if (!next?.startsWith("/")) return HOME;
  let url: URL;
  try {
    url = new URL(next, ORIGIN);
  } catch {
    return HOME;
  }
  if (url.origin !== ORIGIN || url.pathname.startsWith("//") || url.pathname === "/" || /^\/login(\/|$)/.test(url.pathname)) return HOME;
  return url.pathname + url.search + url.hash;
}

export const loginPath = (returnTo: string): string => {
  const path = safeReturnPath(returnTo);
  return path === HOME ? "/login" : `/login?next=${encodeURIComponent(path)}`;
};
