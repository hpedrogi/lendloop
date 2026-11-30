import type { AuthConfig } from "convex/server";

// CLERK_JWT_ISSUER_DOMAIN is set on the Convex deployment
// (`npx convex env set CLERK_JWT_ISSUER_DOMAIN https://<your-app>.clerk.accounts.dev`).
// "convex" must match the name of the JWT template created in Clerk.
export default {
  providers: [
    {
      domain: process.env.CLERK_JWT_ISSUER_DOMAIN!,
      applicationID: "convex",
    },
  ],
} satisfies AuthConfig;
