# Going to production

What would change before real neighbors use LendLoop. This note grows as features land.

## Infrastructure

- Convex **production deployment** (`npx convex deploy`), with its own env vars and secrets, separate
  from dev.
- Clerk **production instance** with its own domain and keys.
- n8n behind HTTPS (reverse proxy with TLS), external task runners, and a managed Postgres with
  backups, or n8n Cloud.
- Next.js on a platform with preview deployments (e.g. Vercel), and Convex deploys run from CI.

## Security

- Rotate HMAC secrets on a schedule; support two active secrets during rotation.
- Move the n8n secrets from `n8n/.env` + `$env` to an external secrets store (n8n external
  secrets or the platform's secret manager) and turn env access in Code nodes back off.
- Reach n8n over HTTPS on a stable domain instead of a quick tunnel, and keep the webhook URL out
  of logs.
- Rate-limit the public query and the HTTP endpoints n8n calls, and `tools.generateImageUploadUrl`
  per member (e.g. `@convex-dev/rate-limiter`), so nobody can fill storage with uploads.
- Restrict the n8n editor to staff (SSO, IP allow-list), and keep webhook URLs out of logs.
- Add a Content Security Policy and the usual security headers.

## Reliability and observability

- Error tracking (e.g. Sentry) on Next.js and Convex actions.
- Alerts on the n8n error workflow, not only logs (e.g. a Slack/Discord node in the error handler).
- Send from a transactional email provider (SES, Postmark, Resend) on a domain with SPF, DKIM
  and DMARC instead of a personal Gmail account, and handle bounces and complaints (stop emailing
  addresses that hard-bounce).
- Deduplicate request notifications inside n8n on the idempotency key (e.g. a Redis or Postgres
  lookup before Send Email), so a Convex retry after a lost `200` cannot email someone twice.
- Send reminders through a per-item loop with its own retry, instead of relying on the next run,
  once volume makes a one-day delay for a failed reminder unacceptable.
- Add a timeout to the Convex → n8n `fetch` so a hanging SMTP server cannot keep the action
  waiting.
- Alerts on top of the admin automation health panel (it only shows failures to whoever opens
  it), plus a "resend" action for notifications that failed for good.
- Use `@convex-dev/workpool` for outbound calls if notification volume grows, for bounded
  parallelism and built-in retries instead of the hand-rolled reschedule.
- Dashboards for webhook latency, failures and retries.

## Scale

- Move listing photos to S3 or Cloudflare R2 behind a CDN (e.g. via the `@convex-dev/r2`
  component), with short-lived presigned URLs and validation before upload (presigned POST
  conditions). The change stays inside `tools.generateImageUploadUrl` and `convex/lib/images.ts`.
- Serve resized variants (card thumbnail vs. full photo) instead of one 1600px image everywhere.

- Replace the admin overview's bounded scans with `@convex-dev/aggregate` counters updated in the
  loan mutations, so counts and averages stay exact past `ADMIN_DASHBOARD_LOANS_LIMIT` loans.

## Data and privacy

- A daily cron that deletes `_storage` files older than a day that no listing references (photos
  uploaded from a form that was then cancelled). It needs a `toolImages` table indexed by storage
  id, since arrays inside `tools` cannot be indexed.
- Delete a listing's photos when its owner deletes their account.

- Retention policy for `automationEvents`, `automationFailures` and old loans (the failure log
  grows by one row per failed attempt and has no cleanup yet).
- Account deletion that removes or anonymizes the user's listings and loans.
