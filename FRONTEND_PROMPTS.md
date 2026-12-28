# Frontend-first: prompts for Claude Code

## Before you start (10 minutes)

1. `mkdir support-agent-platform && cd support-agent-platform && git init`
2. Create `docs/design/` and copy in your screenshots, renamed:
   component-sheet.png, report.png, policies.png, clients.png, inbox.png, approvals.png, team.png, client-overview.png, approval-detail.png, agent-settings.png, approval-queue.png, connections.png, agency-overview.png, activity-logs.png, run-detail.png, login.png, agency-settings.png
3. Save the plan doc as `PLAN.md` in the repo root.
4. Save the file named CLAUDE.md in the repo root.
5. Run `claude`. Press Shift+Tab to enter plan mode for session 1.
6. Use `/clear` between sessions. Commit after each gate.

---

## Session 1: contract and fixtures

> Read CLAUDE.md, PLAN.md and every screenshot in docs/design/. We are building the frontend first against a mock API. Do not build any screen yet.
>
> 1. Write `contract/openapi.yaml` covering: auth, agencies, clients, connections, policies, tickets, runs (list, detail, events), approvals (list, detail, decide), reports, audit events, team members and invites, agency settings, and the Stop agent / resume actions. Money is integer cents. Mask emails in responses.
> 2. Write `src/mocks/fixtures.ts` with one consistent dataset: 1 agency (Northstar Agency), 3 clients (Acme Goods, Northstar Home, Field & Form), about 30 tickets including a refund request, an angry customer and a prompt-injection ticket, orders, runs, approvals and log events. Compute every total from rows. Fix the number inconsistencies listed in CLAUDE.md.
> 3. Set up MSW handlers that serve the fixtures and follow the contract.
> 4. Add a test that checks each fixture total (agency spend, pending approvals, blocked counts, record counts) equals the sum of its parts.
>
> Propose a plan first and wait for approval.

**Gate:** the fixtures test passes and `contract/openapi.yaml` validates.

---

## Session 2: project skeleton and design system

> Read CLAUDE.md. Set up Next.js (App Router, TypeScript strict), Tailwind, shadcn/ui, TanStack Query, MSW, Vitest and Playwright. Generate the typed API client from contract/openapi.yaml. Build `src/styles/tokens.css` and these components to match docs/design/component-sheet.png: Button (primary, secondary, danger, danger-outline, disabled), StatusChip, TextField with error state, ConfirmDialog (used for Stop agent), Toast, ErrorBanner, EmptyState, Skeleton card and table. Add a `/design` route that shows them all like the component sheet. Plan first.

**Gate:** `/design` matches the component sheet; lint, typecheck and tests pass.

---

## Session 3: app shell and login

> Build the login screen (docs/design/login.png) and the app shell: sidebar with workspace switcher, Workspace and Management groups, badge counts from the API, top bar with breadcrumbs and the "Log verified" chip. One consistent shell for every screen: one-line logo lockup and one icon per nav item. Include a role-aware version: approvers do not see Policies editing, Team or Settings. Plan first.

**Gate:** Playwright logs in as admin and as approver and sees the right navigation.

---

## Session 4 to 10: one screen per session

Use this prompt for each, in this order. Do not skip ahead.

> Build the [SCREEN] screen to match docs/design/[FILE].png. Use only the generated API client and design tokens. Follow the decisions in CLAUDE.md where the screenshot differs. Add loading, empty and error states. Add a Playwright test for the main action. Plan first.

| Session | Screen | File | Main action to test |
|---|---|---|---|
| 4 | Client Workspaces | clients.png | Open workspace |
| 5 | Client overview with Stop agent and mode switch | client-overview.png | Stop agent confirm; loosen mode needs confirm |
| 6 | Approvals list and single approval | approvals.png, approval-detail.png | Approve with confirm step; Deny; timed-out and already-decided states |
| 7 | Run timeline | run-detail.png | Expand event details; Stop run |
| 8 | Policies and Rules, Agent settings | policies.png, agent-settings.png | Validation error on a too-high limit |
| 9 | Support Inbox | inbox.png | Send, Edit, Discard on a draft |
| 10 | Activity Logs, Reports, Connections | activity-logs.png, report.png, connections.png | Verify now; open report |

Then: Agency overview, Team Members, Agency Settings.

---

## Final frontend gate

> Write one Playwright test for the main path: log in, open Acme Goods, open an approval over the refund limit, approve it through the confirm step, open the run timeline, then open the monthly report. Then write a list of every screen that is missing from the designs (Stopped state and resume, add-client flow, invite modal, in-app Reports page, alert settings, mobile approval view) and build the Stopped state, resume and mobile approval view.

**Gate:** a non-developer can connect, run, approve and read the report using only the mock API.

---

## When the frontend is done

Hand `contract/openapi.yaml` to the backend phase. Start with Phase 1 of PLAN.md (data and tenancy) and make the real API pass the same Playwright tests by switching MSW off.
