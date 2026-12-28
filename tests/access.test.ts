import { existsSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { HOME, loginPath, safeReturnPath } from "@/lib/return-to";
import { canOpen, routes, routesFor } from "@/lib/routes";

describe("access rules", () => {
  it("shows admins everything", () => {
    expect(routesFor("admin")).toHaveLength(routes.length);
  });

  it("shows approvers five pages", () => {
    expect(routesFor("approver").map((r) => r.title)).toEqual(["Overview", "Support Inbox", "Approvals", "Activity Logs", "Reports"]);
  });

  it("covers sub-pages, and refuses pages that are not listed", () => {
    expect(canOpen("approver", "/approvals/apr_1")).toBe(true);
    expect(canOpen("approver", "/settings/branding")).toBe(false);
    expect(canOpen("admin", "/settings/branding")).toBe(true);
    expect(canOpen("admin", "/approvals-export")).toBe(false);
  });

  it("has a page and its own icon for every nav item", () => {
    for (const r of routes) expect(existsSync(`src/app/(app)${r.path}/page.tsx`), r.path).toBe(true);
    expect(new Set(routes.map((r) => r.icon)).size).toBe(routes.length);
  });
});

describe("return path", () => {
  it.each(["/approvals", "/approvals?status=pending#top", "/clients/cl_acme"])("keeps %s", (path) => {
    expect(safeReturnPath(path)).toBe(path);
  });

  it.each([null, "", "/", "approvals", "https://evil.example", "//evil.example", "/\\evil.example", "/\t/evil.example", "/.//evil.example", "javascript:alert(1)", "/login", "/login?next=/login"])(
    "sends %j home",
    (path) => {
      expect(safeReturnPath(path)).toBe(HOME);
    },
  );

  it("survives the trip through the login link", () => {
    const link = new URL(loginPath("/approvals?status=pending&type=refund"), "http://x.test");
    expect(safeReturnPath(link.searchParams.get("next"))).toBe("/approvals?status=pending&type=refund");
    expect(loginPath(HOME)).toBe("/login");
  });
});
