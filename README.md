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

```bash
cp n8n/.env.example n8n/.env   # fill in the passwords and N8N_ENCRYPTION_KEY
docker compose up -d           # http://localhost:5678
```

## Environment variables

| Variable                            | Where                  | Purpose                                     |
| ----------------------------------- | ---------------------- | ------------------------------------------- |
| `CONVEX_DEPLOYMENT`                 | `.env.local`           | Deployment used by `convex dev` (generated) |
| `NEXT_PUBLIC_CONVEX_URL`            | `.env.local`           | Convex client URL (generated)               |
| `NEXT_PUBLIC_CONVEX_SITE_URL`       | `.env.local`           | Convex HTTP actions URL (generated)         |
| `NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY` | `.env.local`           | Clerk frontend key                          |
| `CLERK_SECRET_KEY`                  | `.env.local`           | Clerk backend key                           |
| `CLERK_JWT_ISSUER_DOMAIN`           | Convex env             | Issuer Convex trusts for Clerk JWTs         |
| `N8N_WEBHOOK_URL`                   | Convex env             | n8n webhook for request notifications       |
| `N8N_WEBHOOK_SECRET`                | Convex env + n8n cred. | HMAC secret, Convex → n8n                   |
| `CONVEX_INBOUND_SECRET`             | Convex env + n8n cred. | HMAC secret, n8n → Convex                   |
| `POSTGRES_*`, `DB_POSTGRESDB_*`     | `n8n/.env`             | n8n database                                |
| `N8N_ENCRYPTION_KEY`                | `n8n/.env`             | Encrypts credentials stored by n8n          |

Secrets never live in code, tests or exported workflow JSON. A test (`n8n/workflows.test.ts`) fails
the build if an exported workflow contains anything that looks like a secret.

## Architecture

```mermaid
flowchart LR
  Browser -- Clerk session --> Next[Next.js]
  Browser -- "queries/mutations + Clerk JWT" --> Convex
  Convex -- "signed webhook (HMAC)" --> n8n
  n8n -- "signed HTTP call (HMAC)" --> Convex
  n8n --> Notify["Email / Discord / log"]
```

- **Next.js** renders the UI. `proxy.ts` only routes visitors: signed-out users are kept out of the
  app area, and signed-in users opening `/` are sent to `/tools` (also the post-sign-in
  destination). The protected sections are listed once in `lib/routes.ts` (whole-segment matching,
  unit-tested).
- **All tools** (`/tools`) loads `tools.listCatalog`, a bounded list (`CATALOG_TOOLS_LIMIT`) with an
  availability flag computed for the chosen date range (or today). Name, category, condition and
  description filters run on the client over that list; a complete date range also hides tools
  that are booked. "Request to borrow" calls `loans.requestLoan`.
- **Convex** owns all data and business rules. Every function checks identity and role itself, so the
  UI is never the security boundary.
- **n8n** handles notifications and the daily overdue reminder job, talking to Convex only through
  signed requests.

## Security and data minimization

Decisions taken so far:

- The public tool list comes from a dedicated query that returns **only `name` and `category`**,
  enforced by an explicit projection and a `returns` validator, and covered by tests.
- Authorization will live in Convex functions, based on `ctx.auth.getUserIdentity()`. Client-sent
  user ids or roles are never trusted.
- Roles are stored in Convex, not in client-editable Clerk metadata. The client-callable
  `users.syncCurrentUser` only copies name and email from the verified JWT. New users always start
  as `user`, and roles are granted through the internal `users.setRole`, which can only be run from
  the CLI.
- The signed-in catalog returns tool fields plus `isAvailable` / `isOwnTool`, never the owner's id,
  name or email: a borrower learns who the lender is only through a loan.
- `loans.requestLoan` derives the borrower from the JWT and the lender from the tool, validates the
  dates (ISO days, `start <= end`, not in the past), rejects borrowing your own tool (`FORBIDDEN`)
  and ranges that overlap an **approved** loan (`DATE_CONFLICT`). Overlapping pending requests are
  allowed on purpose: the owner chooses which one to approve. "Today" is checked against the
  earliest time zone (UTC-12) so a late-evening request is never rejected by the server clock.
- The Clerk JWT carries only the claims Convex needs (`sub`, `name`, `email`).
- Convex errors carry a stable `code` (`convex/lib/constants.ts` → `ERROR_CODES`), mapped to
  friendly messages in `lib/errors.ts`. The UI never shows raw server error text.
- Each direction of the n8n integration has its own HMAC secret.
- n8n is bound to `127.0.0.1` and its credentials are encrypted with `N8N_ENCRYPTION_KEY`.

## Scripts

| Command                 | What it does                                |
| ----------------------- | ------------------------------------------- |
| `npm run dev`           | Next.js dev server                          |
| `npm run dev:convex`    | Convex dev deployment + codegen (watch)     |
| `npm test`              | All Vitest projects (Convex, UI, workflows) |
| `npm run test:coverage` | Tests with V8 coverage                      |
| `npm run typecheck`     | Next route types + `tsc --noEmit`           |
| `npm run lint`          | ESLint                                      |
| `npm run format:check`  | Prettier                                    |

## Production

See [`docs/PRODUCTION.md`](docs/PRODUCTION.md).
