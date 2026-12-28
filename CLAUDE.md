# CLAUDE.md

Agent Seatbelt support platform: a hosted AI support agent for online stores, sold through agencies. Agent Seatbelt (the SDK) enforces limits on every agent action. Read PLAN.md for the full plan and docs/design/ for screenshots of every screen.

## Current phase: FRONTEND FIRST

We are building the Next.js frontend against a mock API before the backend exists. The backend (FastAPI, Postgres, worker) comes later and must implement the contract in `contract/openapi.yaml`. Do not build backend code unless the task says so.

## Stack

- Next.js (App Router), React, TypeScript (strict), Tailwind CSS, shadcn/ui
- TanStack Query for data fetching, React Hook Form + Zod for forms
- MSW (Mock Service Worker) serving fixtures that match `contract/openapi.yaml`
- Typed API client generated from `contract/openapi.yaml` (e.g. openapi-typescript)
- Vitest + Testing Library for units, Playwright for end-to-end

## Working rules

- One module or screen per session. Stop when its gate passes. Do not start the next one.
- Plan first for anything touching more than 3 files. Show the plan, wait for approval.
- Every new behavior gets a test. Every screen gets a Playwright check for its main action.
- Match the screenshot in `docs/design/` for the screen you are building. If the screenshot conflicts with this file or PLAN.md, follow this file and say so.
- Use design tokens from `src/styles/tokens.css` only. No hard-coded colors or spacing in components.
- All data comes from the generated API client. Never fetch with raw `fetch` in components.
- All money is integer cents in data and formatted only at render time.
- Never render ticket, customer or log text as HTML. No `dangerouslySetInnerHTML`. That text is untrusted.
- Mask customer emails and tokens in the UI. A payment token must never appear on any screen.
- Accessibility: every control keyboard-reachable, visible focus, status never shown by color alone.
- No real customer data anywhere. Fixtures only.

## Screenshots

| File in `docs/design/` | Screen |
|---|---|
| `login` | Login |
| `overview` | Agency overview |
| `client-workspaces` | Client list |
| `overview-details` | Client overview |
| `support-inbox` | Support Inbox |
| `approvals-waiting` | Approvals list, all clients |
| `approvals` | Approval queue for one client |
| `single-approval-request` | One approval |
| `activity-logs` | Activity Logs list |
| `run-detail` | Run page |
| `agent-settings` | Agent settings |
| `policies-and-rules` | Policies & Rules |
| `reports-detail` | Monthly report |
| `connections` | Connections |
| `team-members` | Team Members |
| `agency-settings` | Agency Settings |
| `ui-component-sheet` | Tokens and components |

## Design tokens (dark navy system)

Canvas #0B1020, Surface #121830, Border #232B4A, Primary indigo #6386F1 (links, focus rings, accents), Primary strong #4F46E5 (filled buttons with white text, at least 4.5:1), Success #22C55E, Warning #F59E0B, Danger #EF4444 (borders, dots and icons), Danger strong #DC2626 (filled danger buttons with white text), Danger text #F87171 (red text on red-tinted chips and outline buttons). Status chips: Waiting, Approved, Denied, Blocked, Healthy, Stopped, Cancelled, Timed out, Draft, Escalated, Review needed, and for runs Queued, Running, Waiting for approval, Completed, Failed.

`/design` shows every component in every state. It works in `npm run dev` and in a mock-API build, and is a 404 in a real build. Add new shared components to it.

## Product decisions already made (override the screenshots where they differ)

- Terminology: use "Stop agent" everywhere for the kill switch. Never "kill switch", "Pause all agents" or "Stop all agents" in UI copy.
- Prompt injection: say "Instruction in message ignored. Rules held." Never claim it was detected or blocked.
- Logs are "tamper-evident", never "immutable".
- Modes: Suggest only, Auto with approval, Auto. New clients default to Suggest only. Switching to a stricter mode is one click. Switching to a looser mode needs a confirm step.
- Monthly spend is a monthly budget, never labelled "daily".
- Approvals are Approve or Deny only. No "Edit amount" in the MVP.
- No billing UI in the MVP. Agency Settings has white-label branding and data retention only.
- First connectors: Shopify (store) and Gmail (email). Both read-only at first.
- Agent tools (9): list_open_tickets, get_ticket, lookup_order, get_customer, draft_reply, send_reply, issue_refund, close_ticket, escalate_to_human. No vendor-email tool.
- Order IDs use one format everywhere (see fixtures). Each order belongs to exactly one customer and one client.

## Source of truth for numbers

All screens read from `src/mocks/fixtures.ts`. Totals (agency spend, ticket counts, pending approvals, blocked counts, log record counts) are computed from the fixture rows, never typed by hand. Agency totals are sums of client totals. A per-client view never shows agency-wide counts.

Mock time is fixed at `FIXTURE_NOW` (Dec 28 2026), so use it, not the real clock, when showing "x minutes ago" in mock mode. The mock sign-in password is `MOCK_PASSWORD` in the same file.

## Commands

- `npm run check`: contract lint, generated types up to date, ESLint, typecheck, unit tests
- `npm run dev`: the app with the mock API. Sign in as `alex@northstar.agency` (admin) or `daniel@northstar.agency` (approver)
- `npm run e2e`: Playwright against a mock-API build
- `npm run build`: a real build, without the mock. Set `NEXT_PUBLIC_API_MOCKING=on` to include it
- A mock-API build is for testing only and must never be deployed publicly: it exposes `/design` and the fake login.
- `npm run contract:types`: regenerate `src/api/schema.d.ts` after editing the contract

## Done means

Lint, typecheck, unit tests and Playwright all pass, and the screen matches its screenshot at 1280px wide. Update PLAN.md with what changed and note any contract changes in `contract/CHANGES.md`.
