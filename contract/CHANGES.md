# Contract changes

Newest first. Note every change to `openapi.yaml` here, then run `npm run contract:types`.

## Notes from the login and app shell session (2026-12-29)

No change to `openapi.yaml`. The mock now covers two behaviors the backend must also have:

- **Session.** The real backend uses an `HttpOnly`, `Secure` session cookie, and the frontend stores nothing. The mock cannot set such a cookie, so `src/mocks/browser.ts` keeps the signed-in user's id in `sessionStorage`. That is mock-only and must not be copied into real code.
- **Lockout.** `POST /auth/login` answers 429 `account_locked` on the fifth wrong password for an email, and for the next 15 minutes even with the right password. It does the same for emails with no account, so a lock does not reveal who has one.

## 0.1.0 (2026-12-28): first version

Covers auth, agencies, clients, connections, policies, tickets, runs, approvals, reports, audit events, team and agency settings.

**Added beyond PLAN.md's route list, because a screen or the addendum needs it**

- `PUT /auth/agency` (workspace switcher), `POST /auth/password-reset`
- `/log-events`, `/log-events/export`, `/log-integrity` and `/log-integrity/verify` (Activity Logs)
- `POST /clients/{id}/policy/preview`
- `POST /tickets/{id}/draft/send` and `/draft/discard` (Support Inbox)
- `POST /approvals/bulk-deny`. There is no bulk approve.
- `POST /clients/{id}/delete-data`, `PUT /agencies/{id}/settings/logo`

**Behavior the backend must match**

- Stop agent marks waiting approvals `cancelled`, never `denied`. It writes one `agent_stopped` audit event and one `approval_cancelled` audit event per approval.
- The first decision on an approval wins. Later ones get 409 `already_decided`.
- A looser mode needs `confirm: true`, otherwise 409 `confirmation_required`.
- New clients start in `suggest_only`. New connections are always `read_only`.
- Approving on a read-only connection gives `execution_status: manual_required`. Nothing is executed.
- Customer emails are masked by the server, including inside free text. Replies are sent by internal id.
- Resources outside the caller's agency or assigned clients are 404. A role that may not act gets 403.
- Ignored instructions are logged as `instruction_ignored` and never counted as blocked.

**May be added later**

- **Stop one run.** The run page design has a "Stop run" button. For now it is "Stop agent", which stops the whole client. A `POST /runs/{id}/stop` may be wanted later.
- Granting write access to a connection. Connections start read-only and no route upgrades them yet.
- Accepting an invite and setting a new password from a reset link.
- Date ranges on the overview ("Last 30 days"). Totals cover the current calendar month for now.
- Alert settings. That screen is not designed yet.
