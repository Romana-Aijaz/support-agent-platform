import { existsSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { HOME, loginPath, safeReturnPath } from "@/lib/return-to";
import { approvalIdIn, canDecide, canOpen, clientIdIn, findRoute, routes, routesFor, runIdIn, runPath } from "@/lib/routes";

describe("access rules", () => {
  it("shows admins everything", () => {
    expect(routesFor("admin")).toHaveLength(routes.length);
  });

  it("shows approvers seven pages", () => {
    expect(routesFor("approver").map((r) => r.title)).toEqual(["Overview", "Support Inbox", "Agent settings", "Policies & Rules", "Approvals", "Activity Logs", "Reports"]);
  });

  it("covers sub-pages, and refuses pages that are not listed", () => {
    expect(canOpen("approver", "/approvals/apr_1")).toBe(true);
    expect(canOpen("approver", "/settings/branding")).toBe(false);
    expect(canOpen("admin", "/settings/branding")).toBe(true);
    expect(canOpen("admin", "/approvals-export")).toBe(false);
  });

  it("lets approvers open one client's page, but not the client list", () => {
    expect(canOpen("approver", "/clients")).toBe(false);
    expect(canOpen("approver", "/clients/")).toBe(false);
    expect(canOpen("approver", "/clients/cl_acme")).toBe(true);
    expect(canOpen("approver", "/clients/cl_acme/settings")).toBe(false);
    expect(["/clients/cl_acme", "/clients/a%20b", "/clients/%", "/clients", "/overview"].map(clientIdIn)).toEqual(["cl_acme", "a b", "%", null, null]);
  });

  it("reads the request from its page, and lets both roles decide", () => {
    expect(["/approvals/apr_1", "/approvals/apr_1/", "/approvals", "/clients/cl_acme"].map(approvalIdIn)).toEqual(["apr_1", "apr_1", null, null]);
    expect([canDecide("admin"), canDecide("approver")]).toEqual([true, true]);
  });

  it("puts a run under Activity Logs, open to both roles", () => {
    expect(runPath("run_7412")).toBe("/activity-logs/run_7412");
    expect([runPath("run_7412"), runPath("a b"), "/activity-logs", "/approvals/apr_1"].map(runIdIn)).toEqual(["run_7412", "a b", null, null]);
    expect([canOpen("admin", runPath("run_7412")), canOpen("approver", runPath("run_7412"))]).toEqual([true, true]);
    expect(findRoute(runPath("run_7412"))?.title).toBe("Activity Logs");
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
