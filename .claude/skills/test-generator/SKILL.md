---
name: test-generator
description: Use when the user asks to generate tests for a Convex function, HTTP endpoint, helper, React component or n8n workflow; after creating or changing production code; when reproducing a bug; or when asked for a test plan or a test run report.
---

# Test Generator

## Overview

Generates tests following the LendLoop standards (Vitest, `convex-test`, React Testing Library, Playwright).
**Never writes tests before presenting a Test Plan and getting explicit confirmation from the user.**

## Triggers

- "write tests for X", "I need tests for Y", "create a test for Z"
- After creating or changing a function in `convex/`, `lib/` or `components/` (ask: "want me to generate tests?")
- When a bug is reported (write a failing test that reproduces it first)
- When asked for a test plan, coverage check or run report

## Mandatory flow

```
1. Read the target code (whole file) and the related schema/constants
2. Read existing tests nearby to keep the same style
3. Classify the target into one of the 7 categories below
4. Build the Test Plan (format below) and present it
5. WAIT FOR EXPLICIT CONFIRMATION
6. Write the tests (they must fail first when doing TDD)
7. Run: npx vitest run <path>   (or npm run test:e2e for category 7)
8. Report results using the Run Report format
```

## Fixed rules

- Tests live next to the code: `convex/loans.ts` → `convex/loans.test.ts`; `components/ToolCard.tsx` → `components/ToolCard.test.tsx`; E2E in `e2e/*.spec.ts`.
- Names in English: `describe("<module>.<function>")`, `it("rejects when caller is not the tool owner")` — describe behavior, not implementation.
- One behavior per `it`. Arrange / Act / Assert separated by a blank line.
- **No real network, no real secrets.** Stub `fetch` with `vi.stubGlobal`; use fixed fake secrets set in the test (`process.env.N8N_WEBHOOK_SECRET = "test-secret"`).
- Deterministic time: `vi.useFakeTimers()` + `vi.setSystemTime(...)` for anything date-related (overdue, timestamps, replay window).
- No `any`, no `@ts-ignore` in tests either.
- Seed data with small factory helpers in `convex/test.factories.ts` (the extra dot keeps it out of the Convex deploy) (`createUser`, `createTool`, `createLoan`) — never copy-paste inserts.
- Assert on Convex errors by **code** (`FORBIDDEN`, `NOT_FOUND`, `INVALID_TRANSITION`, `DATE_CONFLICT`), not by message text.
- Never commit — leave files for the developer to review.

## Minimum cases per Convex function

| Case                       | Required for                     |
| -------------------------- | -------------------------------- |
| Happy path                 | all                              |
| Unauthenticated caller     | every non-public function        |
| Wrong owner / wrong role   | every function with RBAC         |
| Invalid input / transition | mutations                        |
| Data minimization (shape)  | public queries, webhook payloads |
| Idempotency (call twice)   | write-backs from n8n             |

## Vitest setup (reference)

```ts
// vitest.config.ts
import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    projects: [
      {
        test: {
          name: "convex",
          include: ["convex/**/*.test.ts"],
          environment: "edge-runtime",
          server: { deps: { inline: ["convex-test"] } },
        },
      },
      {
        test: {
          name: "ui",
          include: ["components/**/*.test.tsx", "lib/**/*.test.ts"],
          environment: "jsdom",
          setupFiles: ["./vitest.setup.ts"],
        },
      },
      {
        test: {
          name: "workflows",
          include: ["n8n/**/*.test.ts"],
          environment: "node",
        },
      },
    ],
  },
});
```

## The 7 categories

### 1. Convex query / mutation (business rules + RBAC)

**When:** functions in `convex/*.ts` exported as `query` / `mutation`.

```ts
import { convexTest } from "convex-test";
import { describe, expect, it } from "vitest";
import { api } from "./_generated/api";
import schema from "./schema";
import { createTool, createUser } from "./test.factories";

const modules = import.meta.glob("./**/*.ts");

describe("loans.approve", () => {
  it("approves a pending request when the caller owns the tool", async () => {
    const t = convexTest(schema, modules);
    const owner = await createUser(t, { clerkId: "owner" });
    const borrower = await createUser(t, { clerkId: "borrower" });
    const toolId = await createTool(t, { ownerId: owner });
    const loanId = await t
      .withIdentity({ subject: "borrower" })
      .mutation(api.loans.request, { toolId, startDate: "2026-12-01", endDate: "2026-12-03" });

    await t.withIdentity({ subject: "owner" }).mutation(api.loans.approve, { loanId });

    const loan = await t.run((ctx) => ctx.db.get(loanId));
    expect(loan?.status).toBe("approved");
  });

  it("rejects when the caller is not the tool owner", async () => {
    // ...same arrange...
    await expect(
      t.withIdentity({ subject: "borrower" }).mutation(api.loans.approve, { loanId }),
    ).rejects.toThrow(/FORBIDDEN/);
  });

  it("rejects unauthenticated callers", async () => {
    await expect(t.mutation(api.loans.approve, { loanId })).rejects.toThrow(/UNAUTHENTICATED/);
  });
});
```

**Also check:** public query returns exactly `{ name, category }` (`expect(Object.keys(item).sort()).toEqual(["category", "name"])`), overlapping date ranges are rejected, admin-only mutations fail for `role: "user"`.

---

### 2. Convex HTTP endpoint (n8n → Convex)

**When:** routes in `convex/http.ts`.

```ts
import { signPayload } from "./lib/hmac";

it("returns 401 when the signature is invalid", async () => {
  const t = convexTest(schema, modules);
  process.env.CONVEX_INBOUND_SECRET = "test-secret";

  const response = await t.fetch("/automation/reminder-status", {
    method: "POST",
    headers: { "X-LendLoop-Timestamp": String(Date.now()), "X-LendLoop-Signature": "bad" },
    body: JSON.stringify({ loanId: "x", idempotencyKey: "k" }),
  });

  expect(response.status).toBe(401);
});
```

**Required cases:** valid signature (200), invalid signature (401), missing headers (401), stale timestamp > 5 min (401), same `idempotencyKey` twice creates **one** record.

---

### 3. Internal action calling n8n (Convex → n8n)

**When:** `internalAction` in `convex/automation.ts`.

```ts
it("sends a signed, minimal payload to the n8n webhook", async () => {
  vi.useFakeTimers();
  const fetchMock = vi.fn(async () => new Response(null, { status: 200 }));
  vi.stubGlobal("fetch", fetchMock);
  const t = convexTest(schema, modules);
  // arrange: create loan via mutation that schedules the action

  await t.finishAllScheduledFunctions(vi.runAllTimers);

  const [, init] = fetchMock.mock.calls[0];
  const body = JSON.parse(init.body);
  expect(Object.keys(body).sort()).toEqual([
    "endDate",
    "event",
    "loanId",
    "recipient",
    "startDate",
    "status",
    "toolName",
  ]);
  expect(init.headers["X-LendLoop-Signature"]).toMatch(/^[a-f0-9]{64}$/);
});
```

**Required cases:** payload shape (data minimization), signature header present and verifiable, retry on 5xx, `automationEvents` marked `failed` after last attempt, no retry on 4xx.

---

### 4. Pure helper (`convex/lib/*`, `lib/*`)

**When:** HMAC, date utils, state-transition map, formatters.

Use `it.each` tables:

```ts
it.each([
  ["requested", "approved", true],
  ["requested", "returned", false],
  ["approved", "returned", true],
  ["declined", "approved", false],
])("transition %s → %s allowed = %s", (from, to, expected) => {
  expect(canTransition(from, to)).toBe(expected);
});
```

---

### 5. React component

**When:** files in `components/`.

```tsx
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

it("calls onApprove when the owner clicks Approve", async () => {
  const onApprove = vi.fn();
  render(<IncomingRequestRow request={fakeRequest} onApprove={onApprove} onDecline={vi.fn()} />);

  await userEvent.click(screen.getByRole("button", { name: /approve/i }));

  expect(onApprove).toHaveBeenCalledWith(fakeRequest.id);
});
```

**Rules:** query by role/label (accessibility), never by CSS class; cover empty state, loading state and error message rendering.

---

### 6. n8n workflow lint

**When:** any change in `n8n/workflows/*.json`. Single file `n8n/workflows.test.ts`.

**Assertions per workflow:**

- No string matches secret patterns (`/sk_(live|test)_/`, `/whsec_/`, `/[a-f0-9]{32,}/`, `Bearer `, `password`)
- `credentials` blocks reference only `{ id, name }`
- `settings.errorWorkflow` is set (except on the error workflow itself)
- Every `n8n-nodes-base.httpRequest` node has `retryOnFail: true` and `maxTries >= 3`
- Webhook nodes verify the signature before any side-effect node

---

### 7. E2E (Playwright)

**When:** critical user journeys only: public list visible signed-out; list a tool; request → approve → return; admin removes a listing.

- Use Clerk testing tokens (`@clerk/testing`) — never real credentials.
- Run against `npx convex dev` + `npm run dev`; reset data with an `internal` seed function.

## Test Plan (mandatory format)

```markdown
## Test Plan — <module/function>

**Category:** <1–7>
**File:** <path to test file>

| #   | Scenario                         | Expected           | Type       |
| --- | -------------------------------- | ------------------ | ---------- |
| 1   | Owner approves pending request   | status = approved  | happy path |
| 2   | Borrower tries to approve        | FORBIDDEN          | RBAC       |
| 3   | Anonymous call                   | UNAUTHENTICATED    | auth       |
| 4   | Approve an already declined loan | INVALID_TRANSITION | state      |

**Fixtures/factories needed:** ...
**Mocks:** ...
**Out of scope:** ...
```

## Run Report (format)

```markdown
## Test Run — <date>

- Command: `npx vitest run convex/loans.test.ts`
- Result: X passed, Y failed, Z skipped
- Coverage (if run): convex/ NN% · overall NN%

### Failures

- `<test name>` — <short reason> — <next step>
```
