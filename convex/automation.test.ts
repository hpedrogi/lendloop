/// <reference types="vite/client" />
import { convexTest, type TestConvex } from "convex-test";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { api, internal } from "./_generated/api";
import type { Id } from "./_generated/dataModel";
import { NOTIFICATION_MAX_ATTEMPTS, SIGNATURE_HEADER, TIMESTAMP_HEADER } from "./lib/constants";
import { verifySignature } from "./lib/hmac";
import schema from "./schema";
import { createLoan, createTool, createUser } from "./test.factories";

const modules = import.meta.glob("./**/*.ts");

const WEBHOOK_URL = "https://n8n.example.test/webhook/lendloop-request";
const WEBHOOK_SECRET = "test-webhook-secret";
const NOW = new Date("2026-12-02T12:00:00Z");

const OWNER = { subject: "user_owner" };
const BORROWER = { subject: "user_borrower" };

type TestBackend = TestConvex<typeof schema>;
type FetchInit = { method: string; headers: Record<string, string>; body: string };

const fetchMock = vi.fn<(url: string, init: FetchInit) => Promise<Response>>();

function respondWith(...statuses: number[]) {
  for (const status of statuses) {
    fetchMock.mockResolvedValueOnce(new Response(null, { status }));
  }
}

function sentRequest(index = 0) {
  const [url, init] = fetchMock.mock.calls[index];
  return { url, init, payload: JSON.parse(init.body) as Record<string, unknown> };
}

async function seed(t: TestBackend, status: "requested" | "approved" = "requested") {
  const ownerId = await createUser(t, {
    clerkId: OWNER.subject,
    name: "Olivia Owner",
    email: "olivia@example.test",
  });
  const borrowerId = await createUser(t, {
    clerkId: BORROWER.subject,
    name: "Bruno Borrower",
    email: "bruno@example.test",
  });
  const toolId = await createTool(t, { ownerId, name: "Cordless drill" });
  const loanId = await createLoan(t, {
    toolId,
    borrowerId,
    lenderId: ownerId,
    status,
    startDate: "2026-12-10",
    endDate: "2026-12-12",
  });
  return { ownerId, borrowerId, toolId, loanId };
}

async function listEvents(t: TestBackend, loanId: Id<"loans">) {
  return t.run((ctx) =>
    ctx.db
      .query("automationEvents")
      .withIndex("by_loanId", (q) => q.eq("loanId", loanId))
      .collect(),
  );
}

async function listFailures(t: TestBackend) {
  return t.run((ctx) => ctx.db.query("automationFailures").collect());
}

async function listScheduled(t: TestBackend) {
  return t.run((ctx) => ctx.db.system.query("_scheduled_functions").collect());
}

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(NOW);
  vi.stubGlobal("fetch", fetchMock);
  vi.stubEnv("N8N_WEBHOOK_URL", WEBHOOK_URL);
  vi.stubEnv("N8N_WEBHOOK_SECRET", WEBHOOK_SECRET);
  vi.spyOn(console, "log").mockImplementation(() => {});
});

afterEach(() => {
  fetchMock.mockReset();
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
  vi.useRealTimers();
});

describe("loan mutations schedule a notification", () => {
  it("schedules one for the lender when a loan is requested", async () => {
    const t = convexTest(schema, modules);
    const { toolId } = await seed(t);

    const loanId = await t
      .withIdentity(BORROWER)
      .mutation(api.loans.requestLoan, { toolId, startDate: "2026-12-20", endDate: "2026-12-21" });

    const scheduled = await listScheduled(t);
    expect(scheduled).toHaveLength(1);
    expect(scheduled[0]).toMatchObject({
      name: "automation:sendLoanNotification",
      args: [{ loanId, status: "requested" }],
    });
  });

  it.each([
    ["approveLoan", "approved"],
    ["declineLoan", "declined"],
  ] as const)("schedules one when the lender calls %s", async (mutation, status) => {
    const t = convexTest(schema, modules);
    const { loanId } = await seed(t);

    await t.withIdentity(OWNER).mutation(api.loans[mutation], { loanId });

    const [scheduled] = await listScheduled(t);
    expect(scheduled.args).toEqual([{ loanId, status }]);
  });

  it("schedules one when a loan is marked returned", async () => {
    const t = convexTest(schema, modules);
    const { loanId } = await seed(t, "approved");

    await t.withIdentity(OWNER).mutation(api.loans.markLoanReturned, { loanId, rating: 5 });

    const [scheduled] = await listScheduled(t);
    expect(scheduled.args).toEqual([{ loanId, status: "returned" }]);
  });

  it("schedules one for each pending request cancelled by removing the tool", async () => {
    const t = convexTest(schema, modules);
    const { toolId, loanId } = await seed(t);

    await t.withIdentity(OWNER).mutation(api.tools.removeTool, { toolId });

    const [scheduled] = await listScheduled(t);
    expect(scheduled.args).toEqual([{ loanId, status: "cancelled" }]);
  });
});

describe("automation.sendLoanNotification", () => {
  it("posts a minimal payload about the loan to the n8n webhook", async () => {
    const t = convexTest(schema, modules);
    const { loanId } = await seed(t);
    respondWith(200);

    await t.action(internal.automation.sendLoanNotification, { loanId, status: "requested" });

    const { url, init, payload } = sentRequest();
    expect(url).toBe(WEBHOOK_URL);
    expect(init.method).toBe("POST");
    expect(payload).toEqual({
      event: "loan.status_changed",
      idempotencyKey: `request_notification:${loanId}:requested`,
      loanId,
      status: "requested",
      toolName: "Cordless drill",
      startDate: "2026-12-10",
      endDate: "2026-12-12",
      recipient: { role: "lender", name: "Olivia Owner", email: "olivia@example.test" },
    });
  });

  it.each(["approved", "declined", "returned", "cancelled"] as const)(
    "sends the %s notification to the borrower",
    async (status) => {
      const t = convexTest(schema, modules);
      const { loanId } = await seed(t);
      respondWith(200);

      await t.action(internal.automation.sendLoanNotification, { loanId, status });

      expect(sentRequest().payload.recipient).toEqual({
        role: "borrower",
        name: "Bruno Borrower",
        email: "bruno@example.test",
      });
    },
  );

  it("signs the exact body with the webhook secret and the current time", async () => {
    const t = convexTest(schema, modules);
    const { loanId } = await seed(t);
    respondWith(200);

    await t.action(internal.automation.sendLoanNotification, { loanId, status: "requested" });

    const { init } = sentRequest();
    expect(init.headers["Content-Type"]).toBe("application/json");
    expect(init.headers[TIMESTAMP_HEADER]).toBe(String(NOW.getTime()));
    await expect(
      verifySignature({
        secret: WEBHOOK_SECRET,
        timestamp: init.headers[TIMESTAMP_HEADER],
        signature: init.headers[SIGNATURE_HEADER],
        body: init.body,
        nowMs: NOW.getTime(),
      }),
    ).resolves.toBe(true);
  });

  it("records the notification as sent when n8n accepts it", async () => {
    const t = convexTest(schema, modules);
    const { loanId } = await seed(t);
    respondWith(200);

    await t.action(internal.automation.sendLoanNotification, { loanId, status: "requested" });

    expect(await listEvents(t, loanId)).toMatchObject([
      {
        type: "request_notification",
        status: "sent",
        idempotencyKey: `request_notification:${loanId}:requested`,
      },
    ]);
  });

  it("retries after a server error and records success", async () => {
    const t = convexTest(schema, modules);
    const { loanId } = await seed(t);
    respondWith(503, 200);

    await t.action(internal.automation.sendLoanNotification, { loanId, status: "requested" });
    await t.finishAllScheduledFunctions(vi.runAllTimers);

    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(await listEvents(t, loanId)).toMatchObject([{ status: "sent" }]);
  });

  it(`records a failure after ${NOTIFICATION_MAX_ATTEMPTS} server errors and stops`, async () => {
    const t = convexTest(schema, modules);
    const { loanId } = await seed(t);
    respondWith(500, 502, 503, 200);

    await t.action(internal.automation.sendLoanNotification, { loanId, status: "requested" });
    await t.finishAllScheduledFunctions(vi.runAllTimers);

    expect(fetchMock).toHaveBeenCalledTimes(NOTIFICATION_MAX_ATTEMPTS);
    expect(await listEvents(t, loanId)).toMatchObject([{ status: "failed" }]);
  });

  it("treats a network error as a failed attempt and retries", async () => {
    const t = convexTest(schema, modules);
    const { loanId } = await seed(t);
    fetchMock.mockRejectedValueOnce(new TypeError("fetch failed"));
    respondWith(200);

    await t.action(internal.automation.sendLoanNotification, { loanId, status: "requested" });
    await t.finishAllScheduledFunctions(vi.runAllTimers);

    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(await listEvents(t, loanId)).toMatchObject([{ status: "sent" }]);
  });

  it("records a failure without retrying when n8n rejects the request", async () => {
    const t = convexTest(schema, modules);
    const { loanId } = await seed(t);
    respondWith(401);

    await t.action(internal.automation.sendLoanNotification, { loanId, status: "requested" });
    await t.finishAllScheduledFunctions(vi.runAllTimers);

    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(await listEvents(t, loanId)).toMatchObject([{ status: "failed" }]);
  });

  it("logs every failed attempt with its HTTP status and whether it will retry", async () => {
    const t = convexTest(schema, modules);
    const { loanId } = await seed(t);
    respondWith(500, 502, 503);

    await t.action(internal.automation.sendLoanNotification, { loanId, status: "requested" });
    await t.finishAllScheduledFunctions(vi.runAllTimers);

    const idempotencyKey = `request_notification:${loanId}:requested`;
    const base = { loanId, type: "request_notification", idempotencyKey, reason: "http_error" };
    expect(await listFailures(t)).toMatchObject([
      { ...base, attempt: 1, httpStatus: 500, willRetry: true },
      { ...base, attempt: 2, httpStatus: 502, willRetry: true },
      { ...base, attempt: 3, httpStatus: 503, willRetry: false },
    ]);
  });

  it("logs a network error without an HTTP status", async () => {
    const t = convexTest(schema, modules);
    const { loanId } = await seed(t);
    fetchMock.mockRejectedValueOnce(new TypeError("fetch failed"));
    respondWith(200);

    await t.action(internal.automation.sendLoanNotification, { loanId, status: "requested" });
    await t.finishAllScheduledFunctions(vi.runAllTimers);

    const [failure, ...rest] = await listFailures(t);
    expect(rest).toEqual([]);
    expect(failure).toMatchObject({ attempt: 1, reason: "network_error", willRetry: true });
    expect(failure.httpStatus).toBeUndefined();
  });

  it("logs a rejected request as a final failure", async () => {
    const t = convexTest(schema, modules);
    const { loanId } = await seed(t);
    respondWith(401);

    await t.action(internal.automation.sendLoanNotification, { loanId, status: "requested" });

    expect(await listFailures(t)).toMatchObject([
      { attempt: 1, reason: "http_error", httpStatus: 401, willRetry: false },
    ]);
  });

  it("logs nothing when the first attempt is delivered", async () => {
    const t = convexTest(schema, modules);
    const { loanId } = await seed(t);
    respondWith(200);

    await t.action(internal.automation.sendLoanNotification, { loanId, status: "requested" });

    expect(await listFailures(t)).toEqual([]);
  });

  it("does not notify twice for the same status change", async () => {
    const t = convexTest(schema, modules);
    const { loanId } = await seed(t);
    respondWith(200, 200);

    await t.action(internal.automation.sendLoanNotification, { loanId, status: "requested" });
    await t.action(internal.automation.sendLoanNotification, { loanId, status: "requested" });

    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(await listEvents(t, loanId)).toHaveLength(1);
  });

  it.each(["N8N_WEBHOOK_URL", "N8N_WEBHOOK_SECRET"])(
    "records a failure without calling out when %s is missing",
    async (variable) => {
      const t = convexTest(schema, modules);
      const { loanId } = await seed(t);
      vi.stubEnv(variable, "");

      await t.action(internal.automation.sendLoanNotification, { loanId, status: "requested" });

      expect(fetchMock).not.toHaveBeenCalled();
      expect(await listEvents(t, loanId)).toMatchObject([{ status: "failed" }]);
      expect(await listFailures(t)).toMatchObject([{ reason: "not_configured", willRetry: false }]);
    },
  );

  it("keeps contact details out of the logs", async () => {
    const t = convexTest(schema, modules);
    const { loanId } = await seed(t);
    respondWith(503, 200);

    await t.action(internal.automation.sendLoanNotification, { loanId, status: "requested" });
    await t.finishAllScheduledFunctions(vi.runAllTimers);

    const logged = vi.mocked(console.log).mock.calls.flat().join("\n");
    expect(logged).toContain(loanId);
    expect(logged).not.toMatch(/olivia|bruno|@example\.test|Cordless drill/i);
  });
});
