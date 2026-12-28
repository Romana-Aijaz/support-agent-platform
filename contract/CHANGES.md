# Contract changes

Newest first. Note every change to `openapi.yaml` here, then run `npm run contract:types`.

## Mode behavior (2026-12-29)

- **Added `refund_review`** to `RuleId`, like `reply_review`.

Behavior the backend must match:

- Emit `refund_review` when a refund waits because of the mode (Auto with approval) rather than its amount. Its `threshold_cents` and `threshold_percent` are null.
- Emit `refund_over_threshold` only when the amount is over the refund approval limit, in any mode.
- The rules for each mode are in PLAN.md, "Mode behavior". The stricter of the mode and the policy wins.

## Policies & Rules and Agent settings session (2026-12-29)

No change to `openapi.yaml`.

**Needed later: a version check on the policy.** `PUT /clients/{client_id}/policy` replaces the whole policy, so two admins who save at the same moment can overwrite each other. The app loads the newest policy just before saving and changes only what the person edited, which makes this rare but not impossible. The backend should send an `ETag` with the policy, require `If-Match` on the save, and refuse an old one. That is a contract change, to be made with the backend.

Behavior the backend must match:

- A 422 names each field in `fields`, with a message that can be shown as it is: "Value too high. Maximum allowed is $5,000."
- `blocked_tools` may hold names that are not agent tools. The app shows and keeps them, but only adds agent tools.
- The daily refund limit, the replies per day and low-confidence approval are saved but not enforced yet, and both pages say so. Remove those notes (`NotEnforced` and `NOT_ENFORCED_RULES`) when the backend enforces them.

## Run page session (2026-12-29)

- **Added `spend_so_far_cents` and `tokens_so_far`** to `LogEvent`. Both are required integers. They are running totals for the run, because one step often costs less than a cent.

Behavior the backend must match:

- Write both with each record. They are part of what the record's hash covers.
- Neither ever decreases along a run.
- The last record's totals must equal the run row: `cost.total_cents` and `tokens`. Cost that arrives after the last record needs a record of its own.
- The log export carries both.

No route was added. "Stop run" in the design is still Stop agent, which stops the whole client.

## Approvals session (2026-12-29)

- **Added 403 `Forbidden`** to `POST /approvals/{approval_id}/decision` and `POST /approvals/bulk-deny`. Both roles may decide today, so the mock never sends it. It is for a role that may not decide, or an empty `allowed_approvers` list. No new role was added.

Behavior the mock has and the backend must match:

- Approving a refund also sends the draft reply, if the email connection can write. The confirm step says so.
- `recent_events` holds the newest events without gaps. The app reads the events after a tool call to see that it is waiting, denied or blocked, because the log entry itself never changes.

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
