import { defineApp } from "convex/server";
import { v } from "convex/values";

// Typed deployment env vars for the n8n integration, set with
// `npx convex env set`. Optional so a fresh deployment still pushes: the
// functions that need them fail closed (notification recorded as failed,
// inbound calls answered 401) until they are set.
const app = defineApp({
  env: {
    N8N_WEBHOOK_URL: v.optional(v.string()),
    // Convex -> n8n and n8n -> Convex use different secrets, so leaking one
    // direction does not let anyone forge the other.
    N8N_WEBHOOK_SECRET: v.optional(v.string()),
    CONVEX_INBOUND_SECRET: v.optional(v.string()),
  },
});

export default app;
