# LendLoop

Borrow the drill you need once a year from the neighbor who already owns one.

LendLoop is a neighborhood tool-lending app: neighbors list tools, others request them for a date
range, and n8n workflows send notifications and overdue reminders.

> **Status:** project skeleton. The stack is wired end to end (Next.js ↔ Clerk ↔ Convex, n8n in
> Docker, test harness), and the public tool list works. Lending flows, RBAC and the n8n workflows
> are in progress.

## Stack

| Layer        | Technology                                    |
| ------------ | --------------------------------------------- |
| Frontend     | Next.js 16 (App Router), React 19, Tailwind 4 |
| Auth         | Clerk                                         |
| Data/Backend | Convex                                        |
| Automation   | n8n 2.48 (self-hosted, Docker Compose)        |
| Tests        | Vitest, convex-test, React Testing Library    |

## Local setup

**Requirements:** Node.js 24 (`nvm use`), Docker with Compose, a free [Clerk](https://clerk.com)
account.

### 1. App and Convex

```bash
nvm use
npm install
npm run dev:convex      # first run creates a Convex deployment and writes .env.local
```

Keep `dev:convex` running in its own terminal.

### 2. Clerk

1. Create an application in the Clerk dashboard.
2. **User & authentication → Email:** make the email address **required**. LendLoop uses the email as
   the notification channel, so an account without one cannot be synced (see Troubleshooting).
3. Copy the API keys into `.env.local` (see `.env.example`).
4. **Configure → JWT templates → New template → Convex.** Keep the name exactly `convex` (it must
   match `applicationID` in `convex/auth.config.ts`) and make sure the claims contain at least:

   ```json
   {
     "aud": "convex",
     "name": "{{user.full_name}}",
     "email": "{{user.primary_email_address}}"
   }
   ```

   Nothing else is needed: Convex only copies `name` and `email` into the `users` table, and the
   Clerk user id comes from the standard `sub` claim.

5. Copy the template's **Issuer** URL and tell Convex to trust it. This variable lives on the
   Convex deployment, **not** in `.env.local`, because `auth.config.ts` runs inside Convex:

   ```bash
   npx convex env set CLERK_JWT_ISSUER_DOMAIN https://<your-app>.clerk.accounts.dev
   ```

> **Clerk's native Convex integration.** If **Integrations → Convex** is turned on in Clerk, the
> session token itself carries `aud: "convex"`, and `ConvexProviderWithClerk` sends that token
> instead of the `convex` template. The default session token has no `email` claim. Either add the
> same `name` and `email` claims under **Sessions → Customize session token**, or turn the
> integration off so the template above is used.

### 3. Run the app

```bash
npm run dev             # http://localhost:3000
```

Signing in creates your profile in the Convex `users` table (role `user`). To become an admin, copy
your `clerkId` from that table (Convex dashboard → Data → users) and run:

```bash
npx convex run users:setRole '{"clerkId":"user_...","role":"admin"}'
```

Admins get an **Admin** link in the navigation (`/admin`). It opens on **Overview**, followed by
three management tabs: **Members** (mark or unmark Trusted Lenders), **Listings** (remove any
listing) and **Loans** (every loan). The active tab is kept in the URL (`/admin?tab=loans`) and
only its data is loaded. Each management tab has search filters (name, trust and role; tool or
owner and category; tool or member and status) that run on the client over the bounded lists,
except the loan status, which filters on the server. Hiding the link is only a convenience: every
function in `convex/admin.ts` calls `requireAdmin` on its first line. Admin removal follows the
owner's rules (a tool out on an approved loan cannot be removed; pending requests are cancelled),
and the members list leaves out email and Clerk id because no admin action needs them.

The **Overview** (`admin.getDashboard`) returns aggregates only, never names or ids:

- **Right now:** pending requests, active loans (approved and between their dates) and overdue
  loans (approved, past their end date, not returned).
- **Last 30 days**, by the day each loan was requested: request count, requests per day (chart
  with a screen-reader table), average loan length (approved and returned loans, first and last
  day included), approval rate (approved and returned over every decided request; cancelled and
  pending ones are left out), average return rating, and loans by category and by status.

The browser sends its local date and `getTimezoneOffset()` because a Convex query must not read
the clock and the server has no time zone; days are grouped in the admin's own calendar. Every
read is a bounded index range (`ADMIN_DASHBOARD_LOANS_LIMIT`); past that size the page says the
numbers undercount instead of hiding it (see `docs/PRODUCTION.md` for the aggregate-based fix).

Each **Right now** card and each bar of the requests-per-day chart opens a dialog with the loans
behind that number (`admin.listDashboardLoans`). That query reads the same index range as the
card, so the list matches the count, and returns the same rows as the **Loans** tab (tool and
member names, dates, status), capped at `ADMIN_LOANS_LIMIT` with a notice past it. The overview
itself stays aggregate-only; names are fetched only when an admin opens a detail.

To fill a dev deployment with demo data (two neighbors, eight tools and one loan per lifecycle
status, including an overdue one for the reminder workflow):

```bash
npx convex run seed:seedDemoData    # no-op if the demo data already exists
npx convex run seed:clearDemoData   # removes the demo users and everything attached to them
```

Demo users have `seed_` clerkIds, which Clerk never issues, so nobody can sign in as them. Dates
are relative to the day you run the seed.

### Troubleshooting sign-in

After sign-in, `UserSyncProvider` (`components/providers/UserSync.tsx`) calls
`users.syncCurrentUser` once per session and reports `idle | syncing | synced | error` to the UI.
Failures are logged in the browser as `{"event":"user_sync_failed","code":"..."}`, with no personal
data.

| Symptom                                                   | Cause                                                    | Fix                                                                                         |
| --------------------------------------------------------- | -------------------------------------------------------- | ------------------------------------------------------------------------------------------- |
| "We couldn't read an email address…" (`INVALID_IDENTITY`) | The token has no `email` claim, or the user has no email | Add the claims from step 2.4 (or customize the session token), make email required in Clerk |
| Signed in, but Convex sees nobody (`UNAUTHENTICATED`)     | Template not named `convex`, or issuer not set in Convex | Rename the template; `npx convex env list` must show `CLERK_JWT_ISSUER_DOMAIN`              |
| Convex logs "No auth provider found matching…"            | `CLERK_JWT_ISSUER_DOMAIN` doesn't match the token issuer | Copy the issuer from the JWT template exactly (https, no trailing slash)                    |

### 4. n8n

n8n runs in Docker (pinned image, Postgres for its own data). No n8n.io account is needed: the
owner account the editor asks for on first visit lives only in your local database.

```bash
cp n8n/.env.example n8n/.env      # fill in every value (openssl rand -hex 32 for secrets)
docker compose up -d              # editor on http://localhost:5678
```

Give Convex the same two secrets and the webhook URL. A **local** Convex deployment
(`CONVEX_DEPLOYMENT=local:...`) runs on your machine, so each side reaches the other directly:
n8n calls `http://host.docker.internal:3211` (the default `CONVEX_SITE_URL` in `n8n/.env`) and
Convex calls n8n on `127.0.0.1:5678`.

```bash
set -a; . n8n/.env; set +a        # load the secrets without typing them
npx convex env set N8N_WEBHOOK_URL http://127.0.0.1:5678/webhook/lendloop-request
npx convex env set N8N_WEBHOOK_SECRET "$N8N_WEBHOOK_SECRET"
npx convex env set CONVEX_INBOUND_SECRET "$CONVEX_INBOUND_SECRET"
```

A **cloud** Convex deployment cannot reach your `localhost`. Expose n8n with an account-free
Cloudflare quick tunnel and use its URL instead (it changes on every restart):

```bash
cloudflared tunnel --url http://localhost:5678
npx convex env set N8N_WEBHOOK_URL https://<random>.trycloudflare.com/webhook/lendloop-request
# and in n8n/.env: CONVEX_SITE_URL=https://<deployment>.convex.site, then docker compose up -d
```

Import and publish the workflows: from the editor (**Import from file**, then **Publish** each
one), or from the CLI:

```bash
docker compose cp n8n/workflows n8n:/tmp/workflows
docker compose exec n8n n8n import:workflow --separate --input=/tmp/workflows
for id in LLErrorHandler01 LLRequestNotify1 LLOverdueRemind1; do
  docker compose exec n8n n8n publish:workflow --id=$id
done
```

The workflows keep fixed ids, so each one's `settings.errorWorkflow` still points at the error
handler after import. Publish the error handler too: n8n 2.x refuses to run an unpublished one
("is not active and cannot be executed").

**Email (SMTP).** Both workflows send real emails through n8n's Send Email node:

1. Set `MAIL_FROM` (e.g. `LendLoop <you@gmail.com>`) and `APP_URL` (`http://localhost:3000`) in
   `n8n/.env` and run `docker compose up -d` again so n8n reads them. The sender lives there, never
   in the workflow JSON.
2. In the editor, **Credentials → Add credential → SMTP**, named **LendLoop SMTP**. With Gmail:
   host `smtp.gmail.com`, port `465`, SSL/TLS on, user = your address, password = an
   [app password](https://myaccount.google.com/apppasswords) (needs 2-step verification; your
   normal password does not work). Any SMTP provider works the same way (Resend, Brevo, SES).
3. Open each workflow, select that credential in its **Send email** node, and publish again.
   The export references the credential only by id and name (`LLSmtpCredential` / "LendLoop
   SMTP"), and a credential created in the editor gets a new id. Because the names match, the node
   can look already set while still pointing at the missing id, and publishing then fails with
   _Credential "LendLoop SMTP" no longer exists_: open the dropdown and pick the credential again.

Addresses on domains reserved for testing (RFC 2606 / 6761: `.test`, `.example`, `.invalid`,
`.localhost`, `example.com/.net/.org`) never reach SMTP: an **Is test address?** node routes them to
a log-only step (`notification_skipped` / `reminder_skipped`, ids only). The seed users and the
`convex-test` factories use `@example.test`, so demo data never bounces off a real server; sign in
with your own account to receive the emails.

**Try it:**

- **Request notification:** with two real accounts (yours and a second one), request, approve,
  decline or return a loan. The other party gets the email, the execution list in the editor holds
  the message, and Convex records the outcome (`npx convex data automationEvents`). With a seed user
  on either side, `docker compose logs -f n8n` shows `notification_skipped` instead.
- **Loan reminders:** `npx convex run seed:seedDemoData` creates an overdue loan. Open
  "LendLoop · Loan reminders" and click **Execute workflow** (the "Run now" trigger), or run it
  from the CLI. The CLI needs a free task-broker port because the server already holds the default:
  `docker compose exec -e N8N_RUNNERS_BROKER_PORT=5690 n8n n8n execute --id=LLOverdueRemind1`.
  The seeded loans belong to `@example.test` users, so they are logged as `reminder_skipped`; a
  loan borrowed by your own account gets a real email. Running it again the same day sends
  nothing: reminded loans drop out of the list. The lender
  sees each step land in **My listings → Currently lent**, and the borrower gets a bell entry.
- **Error workflow:** any failing node writes an `n8n_workflow_failed` line to the n8n logs.

## Environment variables

| Variable                            | Where                   | Purpose                                     |
| ----------------------------------- | ----------------------- | ------------------------------------------- |
| `CONVEX_DEPLOYMENT`                 | `.env.local`            | Deployment used by `convex dev` (generated) |
| `NEXT_PUBLIC_CONVEX_URL`            | `.env.local`            | Convex client URL (generated)               |
| `NEXT_PUBLIC_CONVEX_SITE_URL`       | `.env.local`            | Convex HTTP actions URL (generated)         |
| `NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY` | `.env.local`            | Clerk frontend key                          |
| `CLERK_SECRET_KEY`                  | `.env.local`            | Clerk backend key                           |
| `CLERK_JWT_ISSUER_DOMAIN`           | Convex env              | Issuer Convex trusts for Clerk JWTs         |
| `N8N_WEBHOOK_URL`                   | Convex env              | n8n webhook for request notifications       |
| `N8N_WEBHOOK_SECRET`                | Convex env + `n8n/.env` | HMAC secret, Convex → n8n                   |
| `CONVEX_INBOUND_SECRET`             | Convex env + `n8n/.env` | HMAC secret, n8n → Convex                   |
| `CONVEX_SITE_URL`                   | `n8n/.env`              | Where n8n reaches the Convex HTTP actions   |
| `MAIL_FROM`                         | `n8n/.env`              | Sender of notification and reminder emails  |
| `APP_URL`                           | `n8n/.env`              | App URL the email buttons link to           |
| `POSTGRES_*`, `DB_POSTGRESDB_*`     | `n8n/.env`              | n8n database                                |
| `N8N_ENCRYPTION_KEY`                | `n8n/.env`              | Encrypts credentials stored by n8n          |

The three Convex variables are declared (optional, typed) in `convex/convex.config.ts`. Until they
are set, the integration fails closed: notifications are recorded as `failed` and the HTTP
endpoints answer `401`.

SMTP host, user and password are an n8n credential (encrypted with `N8N_ENCRYPTION_KEY`), not an
environment variable. Secrets never live in code, tests or exported workflow JSON. n8n's Code nodes read them with
`$env` from `n8n/.env` (`N8N_BLOCK_ENV_ACCESS_IN_NODE=false` in `docker-compose.yml`), because a
secret typed into a node field would be exported with the workflow. A test
(`n8n/workflows.test.ts`) fails the build if an exported workflow contains anything that looks like
a secret or a literal email address, lacks `settings.errorWorkflow`, has an HTTP node without 3
retries, or lets a webhook reach any node before the signature check. It also checks the email
path: SMTP only from a credential, sender from `MAIL_FROM`, Send Email reachable only through the
test-address guard (whose regex it runs against reserved and real addresses), and the retry and
error-output rules below.

## Architecture

```mermaid
flowchart LR
  Browser -- Clerk session --> Next[Next.js]
  Browser -- "queries/mutations + Clerk JWT" --> Convex
  Convex -- "signed webhook (HMAC)" --> n8n
  n8n -- "signed HTTP call (HMAC)" --> Convex
  n8n --> Notify["Email (SMTP) / log for test addresses"]
```

- **Next.js** renders the UI. `proxy.ts` only routes visitors: signed-out users are kept out of the
  app area, and signed-in users opening `/` are sent to `/tools` (also the post-sign-in
  destination). The protected sections are listed once in `lib/routes.ts` (whole-segment matching,
  unit-tested).
- **All tools** (`/tools`) loads `tools.listCatalog`, a bounded list (`CATALOG_TOOLS_LIMIT`) with an
  availability flag computed for the chosen date range (or today). Name, category, condition and
  description filters run on the client over that list; a complete date range also hides tools
  that are booked. "Request to borrow" calls `loans.requestLoan`.
- **My listings** (`/listings`) loads `tools.listMyListings` and creates, edits and removes listings
  through `tools.createTool`, `tools.updateTool` and `tools.removeTool`.
- **Incoming requests** (`/incoming`) loads `loans.listIncomingRequests` and lets the lender
  approve, decline or mark a loan as returned (`loans.approveLoan`, `loans.declineLoan`,
  `loans.markLoanReturned`). Allowed status changes live in one map,
  `convex/lib/transitions.ts`: `requested → approved | declined | cancelled` and
  `approved → returned`; anything else is `INVALID_TRANSITION`.
- **My requests** (`/requests`) loads `loans.listMyRequests`: only the caller's `requested` and
  `approved` loans (two reads of `by_borrowerId_and_status`), with the tool's cover photo. Approved
  loans sit on top, most urgent first, each with its approval date (`loans.approvedAt`, set by
  `approveLoan`), start and due dates, a countdown bar ("4 of 5 days remaining": full on the first day, emptying daily, amber when due soon, an empty red track and "Time expired · N days overdue" once late) and a status pill ("3 days left", "Due today");
  an overdue card also gets a red border and a red due date. Pending requests are listed below, two per row.
  Declined, cancelled and returned loans are not shown.
- **Header**: the signed-in menu lives in the sticky header (`components/SiteHeader.tsx`), with an
  animated underline on the active view; `app/(app)/template.tsx` remounts on every navigation so
  each screen fades in (skipped under `prefers-reduced-motion`).
- **Notification bell**: every loan status change also writes a row to `notifications` in the same
  transaction (`notifyLoanStatusChange` in `convex/lib/notifications.ts`), for the same recipient
  n8n notifies. Each row has a `type` (`request_received`, `request_approved`, `request_declined`,
  `loan_returned`, `request_cancelled`) that picks the wording and the screen it opens
  (`lib/notifications.ts`): a new request opens **Incoming requests**, everything else **My
  requests**. `notifications.listMyNotifications` returns the latest `NOTIFICATIONS_LIMIT` (10) with
  only type, tool name, time and read flag, plus an unread count capped at
  `UNREAD_NOTIFICATIONS_CAP` ("9+"). Opening a notification marks it read
  (`notifications.markNotificationRead`, `NOT_FOUND` for someone else's id) before navigating;
  "Mark all as read" uses `notifications.markAllNotificationsRead`. Opening the bell alone changes
  nothing, so no update is hidden by accident.
- **Convex** owns all data and business rules. Every function checks identity and role itself, so the
  UI is never the security boundary.
- **n8n** handles notifications and the daily loan reminder job (due soon and overdue), talking to Convex only through
  signed requests.

### n8n integration

```mermaid
sequenceDiagram
  participant M as Loan mutation
  participant A as automation.sendLoanNotification
  participant W as n8n · Request notification
  M->>A: scheduler.runAfter(0, { loanId, status })
  A->>W: POST signed payload
  W-->>A: 200 / 401 / 5xx
  A->>A: 2xx → "sent" · 5xx/network → retry · 4xx/last try → "failed"
  participant R as n8n · Loan reminders
  participant H as convex/http.ts
  R->>H: GET /automation/reminders (signed, daily 09:00 UTC)
  H-->>R: loan-started + due-soon + overdue reminders, with idempotency keys
  R->>H: POST /automation/events (signed, one per reminder)
```

**Request notification.** `requestLoan`, `approveLoan`, `declineLoan`, `markLoanReturned` and the
cancellations done by removing a listing schedule `automation.sendLoanNotification`. Mutations
never call n8n themselves: they stay deterministic, the action runs only if the change commits,
and a failing webhook can never roll back the user's action. The lender hears about new requests;
the borrower about everything else (`NOTIFICATION_RECIPIENT_BY_STATUS`). The payload carries the
event name, idempotency key, loan id, status, tool name, dates and the recipient's role, name and
email — nothing else. The workflow verifies the signature on the **raw body** before any other
node, answers `401` to anything unsigned or older than 5 minutes, builds the message and emails it to
the recipient. **Build message** writes only the content (subject, heading, paragraphs, a
tool/dates panel and a button to the right screen); **Render email**, the same code in both
workflows, lays it out as a table-based HTML email in the app's colors with inline styles (what
Gmail and Outlook render), plus a plain-text alternative, with no n8n footer. Tool and member names
are typed by users, so every value is HTML-escaped, and the button can only point at `APP_URL` plus
one of three fixed app paths. A test runs both nodes' code to check the content for every status,
the escaping and the link rules. The Send Email node retries 3 times, 5 s apart; if
SMTP still fails, the execution fails, the webhook answers `500` and the error workflow logs it,
so Convex retries and finally records `failed` (below). One message per execution means a retry
never re-sends to anyone else. If the email goes out but the `200` is lost, Convex retries and the
recipient can get it twice: deduplicating on the idempotency key inside n8n is left for production
(`docs/PRODUCTION.md`).

**Delivery and retries (Convex side).** 2xx is recorded as `sent`. Network errors, 5xx and 429 are
retried by the action rescheduling itself (`NOTIFICATION_MAX_ATTEMPTS` = 3, delays in
`NOTIFICATION_RETRY_DELAYS_MS`), re-signing each attempt so a retry never carries a stale
timestamp. Other 4xx (bad signature, unknown webhook) would fail again, so they are recorded as
`failed` at once, as is the last failed attempt. The key `request_notification:<loanId>:<status>`
makes a duplicate run a no-op.

**Loan reminders.** A daily schedule (plus a "Run now" trigger) fetches
`GET /automation/reminders`, which returns three kinds of reminder for approved loans, judged on
the UTC day (`convex/lib/reminders.ts`), at most `REMINDERS_BATCH_LIMIT` in all:

- **Loan started** (`loan_started_reminder`): the loan's start day has come, telling the borrower
  when it is due back. A loan approved after that day's run is caught up by the next run while it
  is still running; once the end date has passed the lifecycle shows it as "Not sent".
- **Due soon** (`due_soon_reminder`): the loan ends tomorrow. The end date itself is also in the
  window, so a run missed the day before still warns the borrower; past the end date the reminder
  is no longer useful and the lifecycle shows it as "Not sent".
- **Overdue** (`overdue_reminder`): two days after the end date, then every two days
  (`OVERDUE_REMINDER_FIRST_DAYS_AFTER`, `OVERDUE_REMINDER_INTERVAL_DAYS`) until the loan is returned.

Every reminder is tied to the day it is due, which is the scope of its key:
`loan_started_reminder:<loanId>:<startDate>`, `due_soon_reminder:<loanId>:<endDate − 1>` and `overdue_reminder:<loanId>:<end + 2, +4, …>`. A
re-run on the same day sends nothing, and each two-day nudge gets its own key. If n8n was down,
the next run catches up with the **current** reminder only, so a late borrower gets one nudge and
not a burst of the missed ones. Candidates are read from `loans` on every run, so nothing is
queued while n8n is down.

Each reminder is emailed to the borrower and written back with `POST /automation/events`. A
reminder that cannot be built or emailed goes down the node's error output and is written back as
`failed` instead of stopping the batch, and it stays in the list, so the next run (or **Run now**)
retries it. The Send Email node has no node-level retry on purpose: n8n retries a node by running
it again for **every** item, which would email the borrowers already reached a second time. A later `sent` upgrades the record; a late `failed` never
hides a delivered reminder. The write-back accepts only reminder types, and the key's day must be
one the loan's schedule produces (`isReminderDateFor`), otherwise `404`. The first write-back for a
key also puts a bell notification in the borrower's in-app list, so they hear about it in the app
even if the email failed. A loan marked returned between n8n's fetch and the write-back keeps the
event (the email did go out) but gets no bell entry. Returned loans leave the `approved` index
range, so nothing else is ever sent for them: there is no per-loan job to cancel. Both HTTP nodes retry 3 times with backoff.

**Notification lifecycle in My listings.** "Currently lent" (`loans.listMyLentItems`) shows the
lender's approved loans with the borrower's name, a progress bar from the start to the end date
and five steps: request received, request approved, loan started, 1-day-left reminder and overdue
reminder. Each
step reads **Sent**, **Failed**, **Scheduled <day>**, **Sending** (a notice between retries) or
**Not sent**; a sent overdue reminder also shows when the next one goes out. The query takes the
viewer's `today` (queries cannot read the clock) and reads each step with point lookups by
idempotency key plus one `by_loanId_and_type` read, so its cost per loan is fixed. Like the
activity lines, it never returns payloads or contact details.

**Automation activity in the UI.** Admin loan cards show only the latest event as a button
that opens the loan's full history (`admin.listLoanAutomation`, up to `LOAN_AUTOMATION_LIMIT`
events), so a long-overdue loan never stretches its card. Loan rows read their latest
`LOAN_ACTIVITY_LIMIT` (3) automation events, e.g. "Approval notice sent
5 minutes ago" or "Overdue reminder failed yesterday". The lists read them from `automationEvents`
through the `by_loanId` index (`convex/lib/activity.ts`) and return only type, outcome, the notified
status (parsed from the idempotency key, so nothing extra is stored) and the time — never payloads
or contact details. Anyone who can already see the loan sees its activity. Relative times are
formatted on the client (`lib/relative-time.ts`) and refresh every minute; "failed" is spelled out,
so the warning color is never the only signal.

**Automation health (admin overview).** Below the activity panel, `admin.getAutomationHealth`
shows, for the last 30 days: notifications delivered, queued (last attempt failed and a retry is
scheduled), failed for good, every failed attempt, reminders sent today and a forecast of
reminders due on tomorrow's run (the same `collectDueReminders` the n8n endpoint uses, run for
tomorrow). `automationEvents` keeps only the final outcome per idempotency key, so failed attempts
that a retry later recovered from go to their own table, `automationFailures`: one row per failed
Convex → n8n attempt (attempt number, HTTP status, whether it will retry) and one per reminder n8n
reports as failed. Reasons are a closed set (`http_error`, `network_error`, `not_configured`,
`reported_by_n8n`) — no payloads, error text or contact details are stored. The error log beside
the numbers shows the latest `AUTOMATION_FAILURE_LOG_LIMIT` (8) attempts with the tool name, so an
admin can find the loan. Each count opens a dialog (`admin.listAutomationDetails`) built from the
same reads, so the list always matches the number: the message (e.g. "Approval notice"), who
received it (name and lender/borrower role, never the email), what triggered it (the user action
behind a notification, or the daily run's rule for a reminder), the loan's tool and dates, the
error for failed attempts and when it happened.

**Overview totals.** A "Totals" panel counts members, active listings and loans (all time); each
card opens its admin tab. Counts read up to `ADMIN_TOTALS_LIMIT` (500) rows and show "500+" past
it, like the other bounded admin reads.

**Error workflow.** "LendLoop · Error handler" is set as `settings.errorWorkflow` on both
workflows and logs one structured `n8n_workflow_failed` line (workflow, node, message, execution
id) per failure. When the notification workflow fails, n8n also answers 5xx, so Convex retries and
finally records `failed`: failures are visible on both sides.

## Security and data minimization

Decisions taken so far:

- The public tool list comes from a dedicated query that returns **only `name`, `category` and the
  cover photo URL**, enforced by an explicit projection and a `returns` validator, and covered by
  tests. The photo is listing content, not owner data; storage ids never leave the owner's own
  queries.
- **Listing photos** (1–5 per tool, `TOOL_IMAGES_MIN`/`TOOL_IMAGES_MAX`) use Convex file storage
  rather than S3: upload, authorization and the listing write stay in one system and one
  transaction, with no cloud credentials to manage. Flow: `tools.generateImageUploadUrl` (signed-in
  members only) → the browser POSTs the file → `createTool`/`updateTool` receive the storage ids.
  - The browser redraws every photo on a canvas before upload (`lib/tool-image.ts`), which strips
    EXIF metadata, including the **GPS position** phone photos carry, and shrinks it to
    `TOOL_IMAGE_MAX_DIMENSION`.
  - The server does not trust the client: the mutations read size and content type from the
    `_storage` system table and reject missing, duplicate, oversized or non-JPEG/PNG/WebP files
    with `INVALID_IMAGE`.
  - `updateTool` deletes the files dropped from a listing in the same mutation as the patch, so a
    listing never points at a deleted file and a rejected edit deletes nothing. Soft-deleted
    listings keep their photos, like the rest of their history.
  - `next/image` may only fetch from this deployment's `/api/storage/**` path (`next.config.ts`).
    With a local Convex backend (`127.0.0.1`) the optimizer's private-IP block
    (`dangerouslyAllowLocalIP`) is lifted for that case only; cloud deployments keep it.
  - Known limit: photos uploaded from a form that is then cancelled stay in storage unreferenced
    (see `docs/PRODUCTION.md`).
- Authorization will live in Convex functions, based on `ctx.auth.getUserIdentity()`. Client-sent
  user ids or roles are never trusted.
- Roles are stored in Convex, not in client-editable Clerk metadata. The client-callable
  `users.syncCurrentUser` only copies name and email from the verified JWT. New users always start
  as `user`, and roles are granted through the internal `users.setRole`, which can only be run from
  the CLI.
- The signed-in catalog returns tool fields plus `isAvailable`, never the owner's id, name or email:
  a borrower learns who the lender is only through a loan. It also leaves out the caller's own
  listings, which cannot be borrowed and are managed under **My listings**.
- The **Trusted Lender** badge is the one owner attribute the signed-in lists expose
  (`isOwnerTrusted` on tools, `isLenderTrusted` on loans): a boolean reputation flag, not personal
  data. The public list stays `name`, `category` and cover photo only, so signed-out visitors
  never see it.
- In "Incoming requests" the borrower's name opens a profile (`loans.getBorrowerProfile`). It takes
  a **loan id**, not a user id, and only the lender of that loan may call it (`FORBIDDEN`
  otherwise), so nobody can browse arbitrary members. It returns name, member-since date, the
  Trusted Lender flag and the last `BORROWER_HISTORY_LIMIT` loans with **any** lender, reduced to
  category, dates and status: enough for a track record, without other neighbors' tools, names or
  loan ids. Email stays out; contact goes through n8n.
- `loans.markLoanReturned` requires the lender's **rating** (whole stars, `RETURN_RATING_MIN`–
  `RETURN_RATING_MAX`) and accepts an optional **comment** (trimmed, `RETURN_COMMENT_MAX_LENGTH`).
  Feedback is written in the same mutation as the `approved → returned` transition, so it can only
  exist on a loan its author actually lent and got back; it cannot be added or edited afterwards.
  It appears in the borrower's profile history with an average rating for future lenders.
- `loans.requestLoan` derives the borrower from the JWT and the lender from the tool, validates the
  dates (ISO days, `start <= end`, not in the past), rejects borrowing your own tool (`FORBIDDEN`)
  and ranges that overlap an **approved** loan (`DATE_CONFLICT`). Overlapping pending requests are
  allowed on purpose: the owner chooses which one to approve. "Today" is checked against the
  earliest time zone (UTC-12) so a late-evening request is never rejected by the server clock.
- Listings are always owned by the caller: `tools.createTool` takes no `ownerId`, and edit/remove
  check ownership (`FORBIDDEN`) inside the mutation. Text is trimmed and length-limited on the server
  (`TOOL_NAME_MAX_LENGTH`, `TOOL_DESCRIPTION_MAX_LENGTH`); the client Zod schema mirrors those rules.
- Removing a listing is a **soft delete** (`isActive: false`), so loan history keeps pointing at a
  real tool. It is refused with `TOOL_ON_LOAN` while an approved loan has not been returned, and
  cancels the tool's pending requests, which could never be approved anymore.
- `loans.listMyRequests` and `tools.listMyListings` read the caller from the JWT, so nobody can
  list someone else's loans or tools. "My requests" never returns lender or borrower ids.
- Only the lender can approve, decline or mark a loan as returned (`FORBIDDEN` for the borrower or
  anyone else). Approval checks again for an overlapping **approved** loan (`DATE_CONFLICT`),
  because another pending request for the same days may have been approved since. Other pending
  requests for those days are left as they are; approving one of them later is refused.
- "Incoming requests" shows the borrower's **name only**, never their email: notifications go
  through n8n, so the lender does not need it.
- The Clerk JWT carries only the claims Convex needs (`sub`, `name`, `email`).
- Convex errors carry a stable `code` (`convex/lib/constants.ts` → `ERROR_CODES`), mapped to
  friendly messages in `lib/errors.ts`. The UI never shows raw server error text.
- Each direction of the n8n integration has its own HMAC secret (`N8N_WEBHOOK_SECRET` for Convex →
  n8n, `CONVEX_INBOUND_SECRET` for n8n → Convex), so leaking one cannot forge the other.
- Signatures are HMAC-SHA256 over `timestamp + "." + rawBody` (`X-LendLoop-Timestamp`,
  `X-LendLoop-Signature`), compared in constant time (`convex/lib/hmac.ts`; `timingSafeEqual` in
  n8n). Timestamps more than 5 minutes off in either direction are rejected, which bounds replays
  without storing signatures; the idempotency keys make any replay inside that window harmless.
- Every HTTP endpoint answers the same bare `401` for a missing header, a bad signature, a stale
  timestamp or a missing secret, so a caller learns nothing about which check failed. Bodies are
  parsed as `unknown` and narrowed (`400` otherwise); an idempotency key must name the same loan
  and a real day, and n8n may only write reminder events (`loan_started_reminder`,
  `due_soon_reminder`, `overdue_reminder`), on a day the loan's reminder schedule produces. Loan ids from n8n are
  normalized before use (`404` for anything that is not an existing loan or reminder day).
- The functions n8n and the scheduler reach are `internal*`, so no client can call them.
- Convex and n8n logs carry ids, statuses and outcomes only — never names, emails or tool names.
  Contact details exist only in the payload and in n8n's execution data, as they would for a real
  email.
- n8n is bound to `127.0.0.1` and its credentials are encrypted with `N8N_ENCRYPTION_KEY`.

## Scripts

| Command                 | What it does                                |
| ----------------------- | ------------------------------------------- |
| `npm run dev`           | Next.js dev server                          |
| `npm run dev:convex`    | Convex dev deployment + codegen (watch)     |
| `npm test`              | All Vitest projects (Convex, UI, workflows) |
| `npm run test:coverage` | Tests with V8 coverage                      |
| `npm run test:e2e`      | Playwright journeys (see below)             |
| `npm run typecheck`     | Next route types + `tsc --noEmit`           |
| `npm run lint`          | ESLint                                      |
| `npm run format:check`  | Prettier                                    |

## End-to-end tests (Playwright)

Five journeys in `e2e/` drive the real stack (Clerk, Next.js, Convex) in Chromium:

| Spec                     | Journey                                                                  |
| ------------------------ | ------------------------------------------------------------------------ |
| `public.spec.ts`         | Signed out: landing, public catalog, sign-in button; `/tools` redirects  |
| `listing.spec.ts`        | A member lists a tool with a photo; a neighbor sees it as available      |
| `loan-lifecycle.spec.ts` | Request → approve → mark returned (with rating) → available again        |
| `rbac.spec.ts`           | No admin link or admin tools for a member; no request button on own tool |
| `admin.spec.ts`          | An admin removes another member's listing; it leaves the catalog         |

**Run them** with the local stack already up (`npm run dev:convex` and `npm run dev`); Playwright
reuses the dev server instead of building, so hot reload keeps working:

```bash
npx playwright install chromium   # once
npm run test:e2e                  # report: npx playwright show-report
```

**Accounts.** The setup creates three Clerk users in the **development** instance through the
Backend API (`CLERK_SECRET_KEY` from `.env.local`; a live `sk_live_` key is refused):
`e2e-lender`, `e2e-borrower` and `e2e-admin`, all `+clerk_test@example.com`. Each test signs in
with a one-time sign-in token and Clerk's testing token (`@clerk/testing`), so there is no password
or email code. The admin role is granted the way a real admin gets it, with
`npx convex run users:setRole`. `example.com` is reserved (RFC 2606) and skipped by n8n's
test-address guard, so the journeys never send a real email.

**Data.** Tool names carry a per-run suffix (`E2E Ladder mx9…`), so journeys never collide with each
other or with your own data. The teardown runs `seed:clearE2eData` (the accounts' tools and their
photos, loans, automation history and bell entries) and deletes the Clerk users; the setup does the
same first, in case an earlier run crashed. `clearE2eData` only touches members whose email ends in
the E2E suffix, so a wrong id can never delete a real member.

**Why a fresh sign-in per test.** Reusing a saved `storageState` kept Clerk signed in but lost the
Convex token on its first refresh in a dev instance, so every test signs in again (about two
seconds). The `[Clerk Testing] FAPI request failed … Test ended` lines in the output are token
refreshes cut off when a test closes its page, not failures.

## Production

See [`docs/PRODUCTION.md`](docs/PRODUCTION.md).
