/// <reference types="vite/client" />
import { convexTest, type TestConvex } from "convex-test";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Id } from "./_generated/dataModel";
import { SIGNATURE_HEADER, SIGNATURE_MAX_AGE_MS, TIMESTAMP_HEADER } from "./lib/constants";
import { signPayload } from "./lib/hmac";
import schema from "./schema";
import { createLoan, createTool, createUser } from "./test.factories";

const modules = import.meta.glob("./**/*.ts");

const INBOUND_SECRET = "test-inbound-secret";
const NOW = new Date("2026-12-02T09:00:00Z");
const TODAY = "2026-12-02";
const REMINDERS_PATH = "/automation/reminders";
const EVENTS_PATH = "/automation/events";
// Start date of the seeded loans that were already running before today.
const SEEDED_START_DATE = "2026-11-25";

type TestBackend = TestConvex<typeof schema>;

async function signedHeaders(body: string, timestampMs = NOW.getTime()) {
  const timestamp = String(timestampMs);
  return {
    "Content-Type": "application/json",
    [TIMESTAMP_HEADER]: timestamp,
    [SIGNATURE_HEADER]: await signPayload(INBOUND_SECRET, timestamp, body),
  };
}

async function getReminders(t: TestBackend) {
  return t.fetch(REMINDERS_PATH, { method: "GET", headers: await signedHeaders("") });
}

async function postEvent(t: TestBackend, event: Record<string, unknown>) {
  const body = JSON.stringify(event);
  return t.fetch(EVENTS_PATH, { method: "POST", headers: await signedHeaders(body), body });
}

async function seed(t: TestBackend) {
  const ownerId = await createUser(t, { name: "Olivia Owner", email: "olivia@example.test" });
  const borrowerId = await createUser(t, { name: "Bruno Borrower", email: "bruno@example.test" });
  const toolId = await createTool(t, { ownerId, name: "Family tent" });
  const parties = { toolId, borrowerId, lenderId: ownerId };
  const approved = { ...parties, status: "approved" as const, startDate: SEEDED_START_DATE };
  // Three days late: the reminder of 2026-12-01 (end date + 2) is the current one.
  const overdueId = await createLoan(t, { ...approved, endDate: "2026-11-29" });
  const endsTodayId = await createLoan(t, { ...approved, endDate: TODAY });
  const dueTomorrowId = await createLoan(t, { ...approved, endDate: "2026-12-03" });
  // One day late and two days left: between reminders, so neither is listed.
  await createLoan(t, { ...approved, endDate: "2026-12-01" });
  const twoDaysLeftId = await createLoan(t, { ...approved, endDate: "2026-12-04" });
  // The running loans above already had their start reminder.
  await markLoanStartedSent(t, [endsTodayId, dueTomorrowId, twoDaysLeftId]);
  const startsTodayId = await createLoan(t, {
    ...approved,
    startDate: TODAY,
    endDate: "2026-12-06",
  });
  // Approved after the run of its start day: the next run catches it up.
  const startedLateId = await createLoan(t, {
    ...approved,
    startDate: "2026-11-30",
    endDate: "2026-12-05",
  });
  // Not started yet, so nothing is due for it.
  await createLoan(t, { ...approved, startDate: "2026-12-03", endDate: "2026-12-06" });
  // Only approved loans are ever reminded.
  await createLoan(t, { ...parties, status: "returned", endDate: "2026-11-20" });
  await createLoan(t, { ...parties, status: "requested", endDate: "2026-11-20" });
  await createLoan(t, {
    ...parties,
    status: "requested",
    startDate: TODAY,
    endDate: "2026-12-06",
  });
  return { borrowerId, overdueId, endsTodayId, dueTomorrowId, startsTodayId, startedLateId };
}

async function markLoanStartedSent(t: TestBackend, loanIds: Id<"loans">[]) {
  await t.run(async (ctx) => {
    for (const loanId of loanIds) {
      await ctx.db.insert("automationEvents", {
        loanId,
        type: "loan_started_reminder",
        status: "sent",
        idempotencyKey: loanStartedKey(loanId, SEEDED_START_DATE),
      });
    }
  });
}

function overdueKey(loanId: Id<"loans">) {
  return `overdue_reminder:${loanId}:2026-12-01`;
}

function dueSoonKey(loanId: Id<"loans">) {
  return `due_soon_reminder:${loanId}:${TODAY}`;
}

function loanStartedKey(loanId: Id<"loans">, startDate = TODAY) {
  return `loan_started_reminder:${loanId}:${startDate}`;
}

function overdueEvent(loanId: Id<"loans">, status: "sent" | "failed" = "sent") {
  return { loanId, type: "overdue_reminder", status, idempotencyKey: overdueKey(loanId) };
}

async function listNotifications(t: TestBackend) {
  return t.run((ctx) => ctx.db.query("notifications").collect());
}

// Only what the tests wrote back: the seed's start reminders are left out.
async function listEvents(t: TestBackend) {
  const events = await t.run((ctx) => ctx.db.query("automationEvents").collect());
  return events.filter(
    (event) => event.idempotencyKey !== loanStartedKey(event.loanId, SEEDED_START_DATE),
  );
}

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(NOW);
  vi.stubEnv("CONVEX_INBOUND_SECRET", INBOUND_SECRET);
  vi.spyOn(console, "log").mockImplementation(() => {});
});

afterEach(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
  vi.useRealTimers();
});

describe(`GET ${REMINDERS_PATH}`, () => {
  it("lists loan-started, due-soon and overdue reminders with what each message needs", async () => {
    const t = convexTest(schema, modules);
    const { overdueId, endsTodayId, dueTomorrowId, startsTodayId, startedLateId } = await seed(t);
    const borrower = { name: "Bruno Borrower", email: "bruno@example.test" };

    const response = await getReminders(t);

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({
      date: TODAY,
      reminders: [
        {
          type: "loan_started_reminder",
          loanId: startedLateId,
          idempotencyKey: loanStartedKey(startedLateId, "2026-11-30"),
          toolName: "Family tent",
          startDate: "2026-11-30",
          endDate: "2026-12-05",
          daysPastDue: -3,
          borrower,
        },
        {
          type: "loan_started_reminder",
          loanId: startsTodayId,
          idempotencyKey: loanStartedKey(startsTodayId),
          toolName: "Family tent",
          startDate: TODAY,
          endDate: "2026-12-06",
          daysPastDue: -4,
          borrower,
        },
        {
          type: "due_soon_reminder",
          loanId: endsTodayId,
          idempotencyKey: `due_soon_reminder:${endsTodayId}:2026-12-01`,
          toolName: "Family tent",
          startDate: "2026-11-25",
          endDate: TODAY,
          daysPastDue: 0,
          borrower,
        },
        {
          type: "due_soon_reminder",
          loanId: dueTomorrowId,
          idempotencyKey: dueSoonKey(dueTomorrowId),
          toolName: "Family tent",
          startDate: "2026-11-25",
          endDate: "2026-12-03",
          daysPastDue: -1,
          borrower,
        },
        {
          type: "overdue_reminder",
          loanId: overdueId,
          idempotencyKey: overdueKey(overdueId),
          toolName: "Family tent",
          startDate: "2026-11-25",
          endDate: "2026-11-29",
          daysPastDue: 3,
          borrower,
        },
      ],
    });
  });

  it("leaves out reminders already sent", async () => {
    const t = convexTest(schema, modules);
    const { overdueId, dueTomorrowId, startsTodayId } = await seed(t);
    await postEvent(t, overdueEvent(overdueId));
    await postEvent(t, {
      loanId: startsTodayId,
      type: "loan_started_reminder",
      status: "sent",
      idempotencyKey: loanStartedKey(startsTodayId),
    });
    await postEvent(t, {
      loanId: dueTomorrowId,
      type: "due_soon_reminder",
      status: "sent",
      idempotencyKey: dueSoonKey(dueTomorrowId),
    });

    const response = await getReminders(t);

    const { reminders } = (await response.json()) as { reminders: { loanId: string }[] };
    expect(reminders.map((reminder) => reminder.loanId)).not.toContain(overdueId);
    expect(reminders.map((reminder) => reminder.loanId)).not.toContain(dueTomorrowId);
    expect(reminders.map((reminder) => reminder.loanId)).not.toContain(startsTodayId);
  });

  it("keeps a reminder that failed so the next run retries it", async () => {
    const t = convexTest(schema, modules);
    const { overdueId } = await seed(t);
    await postEvent(t, overdueEvent(overdueId, "failed"));

    const response = await getReminders(t);

    const { reminders } = (await response.json()) as { reminders: { loanId: string }[] };
    expect(reminders.map((reminder) => reminder.loanId)).toContain(overdueId);
  });

  it("rejects an invalid signature with a bare 401", async () => {
    const t = convexTest(schema, modules);
    await seed(t);

    const response = await t.fetch(REMINDERS_PATH, {
      method: "GET",
      headers: { [TIMESTAMP_HEADER]: String(NOW.getTime()), [SIGNATURE_HEADER]: "0".repeat(64) },
    });

    expect(response.status).toBe(401);
    expect(await response.text()).toBe("Unauthorized");
  });
});

describe(`POST ${EVENTS_PATH}`, () => {
  it("records the reminder outcome", async () => {
    const t = convexTest(schema, modules);
    const { overdueId } = await seed(t);

    const response = await postEvent(t, overdueEvent(overdueId));

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ created: true });
    expect(await listEvents(t)).toMatchObject([
      { loanId: overdueId, type: "overdue_reminder", status: "sent" },
    ]);
  });

  it.each([
    ["overdue_reminder", overdueKey],
    ["due_soon_reminder", dueSoonKey],
    ["loan_started_reminder", loanStartedKey],
  ] as const)("puts a %s in the borrower's bell", async (type, buildKey) => {
    const t = convexTest(schema, modules);
    const { borrowerId, overdueId, dueTomorrowId, startsTodayId } = await seed(t);
    const loanIds = {
      overdue_reminder: overdueId,
      due_soon_reminder: dueTomorrowId,
      loan_started_reminder: startsTodayId,
    };
    const loanId = loanIds[type];

    await postEvent(t, { loanId, type, status: "sent", idempotencyKey: buildKey(loanId) });

    const notifications = await listNotifications(t);
    expect(notifications).toMatchObject([{ recipientId: borrowerId, loanId, type }]);
    expect(notifications[0].readAt).toBeUndefined();
  });

  it("stores a replayed write-back only once", async () => {
    const t = convexTest(schema, modules);
    const { overdueId } = await seed(t);

    await postEvent(t, overdueEvent(overdueId));
    const replay = await postEvent(t, overdueEvent(overdueId));

    expect(replay.status).toBe(200);
    expect(await replay.json()).toEqual({ created: false });
    expect(await listEvents(t)).toHaveLength(1);
    expect(await listNotifications(t)).toHaveLength(1);
  });

  it("upgrades a failed reminder to sent when a retry succeeds, without a second bell entry", async () => {
    const t = convexTest(schema, modules);
    const { overdueId } = await seed(t);

    await postEvent(t, overdueEvent(overdueId, "failed"));
    const retry = await postEvent(t, overdueEvent(overdueId, "sent"));

    expect(await retry.json()).toEqual({ created: false });
    expect(await listEvents(t)).toMatchObject([{ status: "sent" }]);
    expect(await listNotifications(t)).toHaveLength(1);
  });

  it("logs a failed reminder once in the error log, ignoring replays", async () => {
    const t = convexTest(schema, modules);
    const { overdueId } = await seed(t);

    await postEvent(t, overdueEvent(overdueId, "failed"));
    await postEvent(t, overdueEvent(overdueId, "failed"));

    const failures = await t.run((ctx) => ctx.db.query("automationFailures").collect());
    expect(failures).toMatchObject([
      {
        loanId: overdueId,
        type: "overdue_reminder",
        idempotencyKey: overdueKey(overdueId),
        attempt: 1,
        reason: "reported_by_n8n",
        willRetry: false,
      },
    ]);
  });

  it("logs nothing in the error log for a sent reminder", async () => {
    const t = convexTest(schema, modules);
    const { overdueId } = await seed(t);

    await postEvent(t, overdueEvent(overdueId, "sent"));

    expect(await t.run((ctx) => ctx.db.query("automationFailures").collect())).toEqual([]);
  });

  it("never downgrades a sent reminder to failed", async () => {
    const t = convexTest(schema, modules);
    const { overdueId } = await seed(t);

    await postEvent(t, overdueEvent(overdueId, "sent"));
    await postEvent(t, overdueEvent(overdueId, "failed"));

    expect(await listEvents(t)).toMatchObject([{ status: "sent" }]);
  });

  it("records a reminder for a loan returned after n8n fetched it, without a bell entry", async () => {
    const t = convexTest(schema, modules);
    const { overdueId } = await seed(t);
    await t.run((ctx) => ctx.db.patch("loans", overdueId, { status: "returned" }));

    const response = await postEvent(t, overdueEvent(overdueId));

    expect(await response.json()).toEqual({ created: true });
    expect(await listEvents(t)).toMatchObject([{ loanId: overdueId, status: "sent" }]);
    expect(await listNotifications(t)).toHaveLength(0);
  });

  it.each([
    ["missing headers", {}],
    ["an invalid signature", { [TIMESTAMP_HEADER]: "1", [SIGNATURE_HEADER]: "0".repeat(64) }],
  ])("rejects %s with a bare 401", async (_label, headers) => {
    const t = convexTest(schema, modules);
    const { overdueId } = await seed(t);

    const response = await t.fetch(EVENTS_PATH, {
      method: "POST",
      headers,
      body: JSON.stringify({ loanId: overdueId }),
    });

    expect(response.status).toBe(401);
    expect(await response.text()).toBe("Unauthorized");
    expect(await listEvents(t)).toHaveLength(0);
  });

  it("rejects a correctly signed request that is too old", async () => {
    const t = convexTest(schema, modules);
    const { overdueId } = await seed(t);
    const body = JSON.stringify(overdueEvent(overdueId));

    const response = await t.fetch(EVENTS_PATH, {
      method: "POST",
      headers: await signedHeaders(body, NOW.getTime() - SIGNATURE_MAX_AGE_MS - 1),
      body,
    });

    expect(response.status).toBe(401);
  });

  it("rejects every call when the inbound secret is not configured", async () => {
    const t = convexTest(schema, modules);
    await seed(t);
    vi.stubEnv("CONVEX_INBOUND_SECRET", "");

    const response = await getReminders(t);

    expect(response.status).toBe(401);
  });

  it("rejects a body that is not JSON", async () => {
    const t = convexTest(schema, modules);
    await seed(t);
    const body = "not json";

    const response = await t.fetch(EVENTS_PATH, {
      method: "POST",
      headers: await signedHeaders(body),
      body,
    });

    expect(response.status).toBe(400);
  });

  it.each([
    ["an unknown status", () => ({ status: "maybe" })],
    ["a type n8n may not write", () => ({ type: "request_notification" })],
    ["a key for another loan", () => ({ idempotencyKey: `overdue_reminder:other:${TODAY}` })],
    [
      "a key of another reminder type",
      (loanId: Id<"loans">) => ({ idempotencyKey: `due_soon_reminder:${loanId}:2026-11-28` }),
    ],
    [
      "a key with an invalid date",
      (loanId: Id<"loans">) => ({ idempotencyKey: `overdue_reminder:${loanId}:2026-13-40` }),
    ],
    ["a missing field", () => ({ status: undefined })],
  ])("rejects %s with 400", async (_label, buildOverrides) => {
    const t = convexTest(schema, modules);
    const { overdueId } = await seed(t);

    const response = await postEvent(t, {
      ...overdueEvent(overdueId),
      ...buildOverrides(overdueId),
    });

    expect(response.status).toBe(400);
    expect(await listEvents(t)).toHaveLength(0);
  });

  it("answers 404 for a loan that does not exist", async () => {
    const t = convexTest(schema, modules);
    const { overdueId } = await seed(t);
    await t.run((ctx) => ctx.db.delete("loans", overdueId));

    const response = await postEvent(t, overdueEvent(overdueId));

    expect(response.status).toBe(404);
  });

  it.each([
    ["an overdue reminder off the two-day cadence", "overdue_reminder", "2026-12-02"],
    ["a due-soon reminder not on the day before the end date", "due_soon_reminder", "2026-11-27"],
    ["a loan-started reminder not on the start date", "loan_started_reminder", TODAY],
  ])("answers 404 for %s", async (_label, type, day) => {
    const t = convexTest(schema, modules);
    const { overdueId } = await seed(t);

    const response = await postEvent(t, {
      loanId: overdueId,
      type,
      status: "sent",
      idempotencyKey: `${type}:${overdueId}:${day}`,
    });

    expect(response.status).toBe(404);
    expect(await listEvents(t)).toHaveLength(0);
  });

  it("answers 404 for an id that is not a loan id", async () => {
    const t = convexTest(schema, modules);
    await seed(t);

    const response = await postEvent(t, {
      loanId: "not-a-loan",
      type: "overdue_reminder",
      status: "sent",
      idempotencyKey: `overdue_reminder:not-a-loan:${TODAY}`,
    });

    expect(response.status).toBe(404);
  });
});
