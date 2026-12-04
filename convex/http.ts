import { httpRouter } from "convex/server";
import { internal } from "./_generated/api";
import { env, httpAction } from "./_generated/server";
import {
  AUTOMATION_EVENT_STATUSES,
  REMINDER_EVENT_TYPES,
  SIGNATURE_HEADER,
  TIMESTAMP_HEADER,
  type AutomationEventStatus,
  type ReminderEventType,
} from "./lib/constants";
import { isIsoDate, toIsoDate } from "./lib/dates";
import { verifySignature } from "./lib/hmac";
import { parseIdempotencyKey } from "./lib/idempotency";

// Endpoints called by n8n. Every request must carry a fresh HMAC signature
// made with CONVEX_INBOUND_SECRET; anything else gets the same bare 401, so a
// caller cannot tell a missing header from a wrong secret.

const http = httpRouter();

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

function textResponse(text: string, status: number): Response {
  return new Response(text, { status });
}

async function isSignedByN8n(request: Request, body: string): Promise<boolean> {
  const secret = env.CONVEX_INBOUND_SECRET;
  if (!secret) {
    console.log(JSON.stringify({ event: "inbound_not_configured" }));
    return false;
  }
  const isValid = await verifySignature({
    secret,
    timestamp: request.headers.get(TIMESTAMP_HEADER),
    signature: request.headers.get(SIGNATURE_HEADER),
    body,
    nowMs: Date.now(),
  });
  if (!isValid) {
    console.log(JSON.stringify({ event: "inbound_rejected", path: new URL(request.url).pathname }));
  }
  return isValid;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isAutomationEventStatus(value: unknown): value is AutomationEventStatus {
  return (AUTOMATION_EVENT_STATUSES as readonly unknown[]).includes(value);
}

function isReminderEventType(value: unknown): value is ReminderEventType {
  return (REMINDER_EVENT_TYPES as readonly unknown[]).includes(value);
}

type ReminderOutcome = {
  loanId: string;
  type: ReminderEventType;
  status: AutomationEventStatus;
  idempotencyKey: string;
};

// n8n may only report reminders, and the key must name the same type, the
// same loan and a real day, so a write-back can never be filed under another
// loan. Whether the day fits the loan's schedule is checked in the mutation.
function parseReminderOutcome(body: unknown): ReminderOutcome | null {
  if (!isRecord(body)) {
    return null;
  }
  const { loanId, type, status, idempotencyKey } = body;
  if (
    typeof loanId !== "string" ||
    !isReminderEventType(type) ||
    !isAutomationEventStatus(status) ||
    typeof idempotencyKey !== "string"
  ) {
    return null;
  }
  const key = parseIdempotencyKey(idempotencyKey);
  if (key === null || key.type !== type || key.loanId !== loanId || !isIsoDate(key.scope)) {
    return null;
  }
  return { loanId, type, status, idempotencyKey };
}

http.route({
  path: "/automation/reminders",
  method: "GET",
  handler: httpAction(async (ctx, request) => {
    // A GET has no body, so the signature covers the timestamp alone.
    if (!(await isSignedByN8n(request, ""))) {
      return textResponse("Unauthorized", 401);
    }
    // Reminders are judged on the UTC day, the same day used in their keys.
    const result = await ctx.runQuery(internal.automation.listDueReminders, {
      today: toIsoDate(Date.now()),
    });
    return jsonResponse(result);
  }),
});

http.route({
  path: "/automation/events",
  method: "POST",
  handler: httpAction(async (ctx, request) => {
    // The signature covers the raw bytes, so the body is read as text first.
    const rawBody = await request.text();
    if (!(await isSignedByN8n(request, rawBody))) {
      return textResponse("Unauthorized", 401);
    }

    let body: unknown;
    try {
      body = JSON.parse(rawBody);
    } catch {
      return textResponse("Bad Request", 400);
    }
    const outcome = parseReminderOutcome(body);
    if (outcome === null) {
      return textResponse("Bad Request", 400);
    }

    const result = await ctx.runMutation(internal.automation.recordReminderOutcome, outcome);
    if (result === null) {
      return textResponse("Not Found", 404);
    }
    return jsonResponse(result);
  }),
});

export default http;
