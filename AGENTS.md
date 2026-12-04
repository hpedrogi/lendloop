<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

# AGENTS.md — LendLoop

> Take-home assignment for the **Full-Stack Developer** role at Fluence (via Remotive).
> Source: https://remotive.com/remote-jobs/software-development/full-stack-developer-2091165
>
> This file is the single source of truth for any AI agent working in this repo.
> `CLAUDE.md` only imports it.

## 1. What we are building

**LendLoop** is a neighborhood tool-lending web app. Neighbors list tools they are willing to lend,
others request to borrow them for a date range, and n8n sends automated notifications and reminders.

The reviewers will grade, in this order of weight:

1. Code structure and clarity
2. Security-minded thinking
3. UX and practicality
4. Integration design, reliability and error handling (n8n)
5. Documentation and reasoning

Every decision must be defensible in a follow-up technical interview — prefer simple, explicit,
well-documented solutions over clever ones.

## 2. Stack (fixed by the assignment — do not swap)

| Layer        | Technology                                                           |
| ------------ | -------------------------------------------------------------------- |
| Runtime      | Node.js 24 (`.nvmrc`) — run `nvm use` before any npm command         |
| Frontend     | Next.js 16 (App Router) + React 19 + TypeScript (strict)             |
| Auth         | Clerk v7 / Core 3 (JWT template `convex`)                            |
| Data/Backend | Convex (schema, queries, mutations, actions, HTTP)                   |
| Automation   | n8n 2.x self-hosted via Docker Compose (pinned image)                |
| Styling      | Tailwind CSS 4 (clean, minimal layout)                               |
| Validation   | Convex `v` validators on every function; Zod on the client forms     |
| Tests        | Vitest 5 + `convex-test` + React Testing Library; Playwright for E2E |

### Version gotchas (verified against the installed packages)

- **Next.js 16:** middleware is now `proxy.ts` at the repo root. `cacheComponents` is on: anything that reads request data (cookies, headers, session) must sit behind `<Suspense>`. Read `node_modules/next/dist/docs/` before using an API you have not used in this repo yet.
- **Clerk Core 3:** `<SignedIn>` / `<SignedOut>` / `<Protect>` were removed — use `<Show when="signed-in">` / `<Show when="signed-out">`. `auth()` and `clerkMiddleware()` come from `@clerk/nextjs/server`.
- **Convex + Clerk:** the client uses `ConvexProviderWithClerk` from `convex/react-clerk` with Clerk's `useAuth`. `convex/auth.config.ts` reads `CLERK_JWT_ISSUER_DOMAIN` from the Convex deployment env (not from `.env.local`).

## 3. Functional requirements (checklist)

### Public (signed-out)

- [ ] Page with the LendLoop name and a short tagline
- [ ] Read-only list of available tools showing **only `name`, `category` and the cover photo URL** (no owner data, no storage ids) — served by a dedicated public query with an explicit projection
- [ ] Sign-in button wired to Clerk

### Signed-in user

- [ ] List a tool: `name`, `category` (`power_tools` | `garden` | `kitchen` | `camping` | ...), `condition`, short `description`, and 1–5 photos (the first is the cover, shown in the public list and the catalog)
- [ ] Request to borrow a tool for a date range
- [ ] Approve / decline requests on **own** tools
- [ ] Mark a loan as returned
- [ ] Views: all tools with availability status (filter by category), **My listings**, **My requests**, **Incoming requests**

### Roles (RBAC enforced inside Convex functions, never only in the UI)

- **user:** create/edit/delete only own listings; act only on requests involving own tools or own borrowing
- **admin:** remove any listing, view all loans, mark a lender as **Trusted Lender**

### n8n automation (minimum two workflows)

1. **Request notification** — when a borrow request is created or changes status, Convex calls an n8n webhook; the workflow notifies the relevant user (logged mock / email / Discord). Payload carries **only the fields it needs**.
2. **Overdue reminders** — daily schedule; fetches overdue loans from a Convex HTTP endpoint, reminds each borrower, writes the reminder status back to Convex.
3. **Error workflow** — referenced by both workflows via `settings.errorWorkflow`; failures are never silent.

### Bonus

- [ ] Per-loan automation activity in the UI (e.g. "Reminder sent 2 days ago")

### Deliverables

- [ ] Public GitHub repo with the source
- [ ] Exported n8n workflow JSON in `n8n/workflows/` (**no secrets inside**)
- [ ] `README.md`: local setup (incl. `docker-compose.yml` for n8n), env vars, architecture, security & data-minimization decisions
- [ ] `docs/PRODUCTION.md`: short note on what would change for production

## 4. Architecture

```
proxy.ts                    Clerk proxy (Next 16 "middleware"): redirects signed-out users away from the app area
app/                        Next.js App Router
  page.tsx                  public landing + public tool list
  (app)/                    signed-in area (protected by proxy.ts; real authorization lives in Convex)
    tools/                  all tools, category filter, availability
    listings/               my listings (CRUD)
    requests/               my requests (as borrower)
    incoming/               incoming requests (as lender)
    admin/                  admin-only views
components/                 presentational components (no data fetching logic)
lib/                        client-side helpers, Zod schemas, formatters
convex/
  schema.ts                 tables + indexes
  lib/auth.ts               requireUser / requireAdmin / requireToolOwner
  lib/hmac.ts               sign / verify (Web Crypto, constant-time compare)
  lib/constants.ts          categories, statuses, time windows
  users.ts                  user sync from Clerk identity
  tools.ts                  tool queries & mutations
  loans.ts                  loan lifecycle (request → approve/decline → returned)
  admin.ts                  admin-only mutations
  automation.ts             internal actions that call n8n + write-back mutations
  http.ts                   HTTP routes consumed by n8n (HMAC-protected)
  *.test.ts                 convex-test suites next to the code they test
n8n/
  workflows/                exported workflow JSON (sanitized)
docs/
  PRODUCTION.md
docker-compose.yml          n8n (+ its Postgres)
```

### Data model (initial proposal)

- `users`: `clerkId` (index), `name`, `email`, `role` (`user` | `admin`), `isTrustedLender`
- `tools`: `ownerId` (index), `name`, `category` (index), `condition`, `description`, `imageIds` (1–5 `_storage` ids, first = cover), `isActive`
- `loans`: `toolId` (index), `borrowerId` (index), `lenderId` (index), `startDate`, `endDate`, `status` (`requested` | `approved` | `declined` | `returned` | `cancelled`), `returnedAt`
- `automationEvents`: `loanId` (index), `type` (`request_notification` | `overdue_reminder`), `status` (`sent` | `failed`), `idempotencyKey` (unique index), `createdAt`

### Key rules

- **Identity comes from `ctx.auth.getUserIdentity()` only.** Never accept `userId`, `ownerId` or `role` as a function argument to decide authorization.
- **Role lives in Convex** (`users.role`), changed only by an `internalMutation` run from the CLI (`npx convex run`) or by an existing admin. Never trust Clerk public metadata sent from the client.
- **State transitions are validated server-side** (e.g. only `requested → approved|declined`, only `approved → returned`). Keep the transition map in one place.
- **Overlapping loans** for the same tool and date range must be rejected in the mutation.
- Outbound calls to n8n happen in an `internalAction` scheduled via `ctx.scheduler.runAfter(0, ...)` from the mutation — mutations stay deterministic.

## 5. Integration security (both directions)

- **Convex → n8n:** body signed with HMAC-SHA256 (`N8N_WEBHOOK_SECRET`). Headers: `X-LendLoop-Timestamp`, `X-LendLoop-Signature`. Signature covers `timestamp + "." + rawBody`. n8n verifies with the Crypto node and rejects stale timestamps (> 5 min).
- **n8n → Convex:** HTTP endpoints in `convex/http.ts` verify the same scheme with `CONVEX_INBOUND_SECRET` (different secret per direction). Reject on missing/invalid signature with `401`, never leak why.
- **Constant-time comparison** for signatures.
- **Idempotent write-backs:** every write-back carries an `idempotencyKey` (e.g. `overdue_reminder:<loanId>:<YYYY-MM-DD>`); the mutation returns the existing record if the key already exists.
- **Data minimization:** webhook payloads carry IDs, tool name, dates, status and the recipient's contact — nothing else. The public query returns only `name`, `category` and the cover photo URL. Photos are re-encoded in the browser before upload so EXIF/GPS metadata never reaches storage.
- **Secrets** only in `.env.local`, Convex env vars (`npx convex env set`) and n8n credentials. Never in code, tests, fixtures, or exported workflow JSON. Keep `.env.example` updated with every new variable (empty values).
- **Retries:** n8n HTTP nodes with retry on fail (3 attempts, backoff); Convex action retries only on network/5xx, and records `failed` status after the last attempt.

## 6. Code standards

- Language: **English** for all code, comments, commits and docs.
- TypeScript `strict: true`; **no `any`** (use `unknown` + narrowing). No `@ts-ignore`.
- Naming: `camelCase` for variables/functions, `PascalCase` for components/types, `SCREAMING_SNAKE_CASE` for constants, `kebab-case` for file names except React components (`ToolCard.tsx`).
- Functions do one thing and are named with verbs (`requestLoan`, `approveLoan`, `verifySignature`).
- No magic strings/numbers — categories, statuses, time windows live in `convex/lib/constants.ts` and are reused by the frontend.
- Every Convex function declares `args` **and** `returns` validators.
- Authorization helpers are called on the **first lines** of every non-public function.
- Prefer `internalQuery` / `internalMutation` / `internalAction` for anything n8n or the scheduler calls.
- Always query with indexes (`withIndex`); never `.filter()` over a full table scan.
- Server Components by default; `"use client"` only where interactivity is needed.
- Comments explain **why**, never **what**. No dead code, no commented-out code.
- Explicit error handling: throw `ConvexError` with a stable code (`FORBIDDEN`, `NOT_FOUND`, `INVALID_TRANSITION`, `DATE_CONFLICT`) and map it to user-friendly messages in the UI. Never swallow errors with an empty `catch`.
- Logs are structured (`console.log(JSON.stringify({ event, loanId, status }))`) and **never contain PII or secrets**.
- No unnecessary abstractions — the minimum complexity that solves the requirement.
- Accessibility: semantic HTML, labels on every input, keyboard-navigable dialogs, visible focus.

## 7. Commands

```bash
nvm use                        # Node 24
npm install
npm run dev:convex             # Convex dev deployment (keep running)
npm run dev                    # Next.js on http://localhost:3000
docker compose up -d           # n8n on http://localhost:5678

npm run lint
npm run typecheck
npm run format:check
npm test                       # Vitest (Convex + components + workflow lint)
npm run test:coverage
npm run test:e2e               # Playwright (added with the first E2E journey)
```

## 8. Tests

- **TDD:** write the failing test first, then the implementation.
- Every Convex function must have tests for: happy path, unauthenticated caller, wrong role / not the owner, invalid input or invalid state transition.
- HMAC helpers and HTTP endpoints must have tests for valid signature, invalid signature, missing headers, stale timestamp and replay (same idempotency key twice).
- Exported n8n workflows are linted by a test (no secrets, `errorWorkflow` set, retries enabled on HTTP nodes).
- Use the **`test-generator`** skill (`.claude/skills/test-generator/SKILL.md`) to plan and write tests. Present the test plan and wait for confirmation before writing tests.
- Coverage target: ≥ 90% on `convex/` (business rules), ≥ 70% overall.

## 9. Agent workflow

1. Read this file and the relevant code before proposing changes.
2. For non-trivial features, present a short plan (files, functions, tests) before coding.
3. Write tests first (section 8), then implementation, then run `npm run lint && npm run typecheck && npm test`.
4. Update `README.md` / `docs/` whenever a decision, env var or command changes.
5. Never invent requirements outside section 3 without asking — suggest them as optional improvements instead.

## 10. Git

- **Never commit, push or create branches unless the user explicitly asks.** Leave changes in the working tree for review.
- When asked to commit: Conventional Commits (`feat:`, `fix:`, `test:`, `docs:`, `chore:`), small and focused.
- Never commit `.env*` files (except `.env.example`), n8n data volumes, or exported workflows that contain credentials.

<!-- convex-ai-start -->

This project uses [Convex](https://convex.dev) as its backend.

When working on Convex code, **always read
`convex/_generated/ai/guidelines.md` first** for important guidelines on
how to correctly use Convex APIs and patterns. The file contains rules that
override what you may have learned about Convex from training data.

Convex agent skills for common tasks can be installed by running
`npx convex ai-files install`.

<!-- convex-ai-end -->
