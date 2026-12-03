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
- Rate-limit the public query and the HTTP endpoints n8n calls.
- Restrict the n8n editor to staff (SSO, IP allow-list), and keep webhook URLs out of logs.
- Add a Content Security Policy and the usual security headers.

## Reliability and observability

- Error tracking (e.g. Sentry) on Next.js and Convex actions.
- Alerts on the n8n error workflow, not only logs.
- Dashboards for webhook latency, failures and retries.

## Scale

- Replace the admin overview's bounded scans with `@convex-dev/aggregate` counters updated in the
  loan mutations, so counts and averages stay exact past `ADMIN_DASHBOARD_LOANS_LIMIT` loans.

## Data and privacy

- Retention policy for `automationEvents` and old loans.
- Account deletion that removes or anonymizes the user's listings and loans.
