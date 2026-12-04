"use client";

import { useQuery } from "convex/react";
import type { FunctionReturnType } from "convex/server";
import { useState } from "react";
import { api } from "@/convex/_generated/api";
import {
  AUTOMATION_EVENT_TYPE_LABELS,
  AUTOMATION_FAILURE_REASON_LABELS,
  AUTOMATION_HEALTH_ROWS_LIMIT,
  type AutomationDetailKind,
} from "@/convex/lib/constants";
import { formatTimestampDate } from "@/lib/local-date";
import { formatRelativeTime } from "@/lib/relative-time";
import { useNow } from "@/lib/use-now";
import { AutomationDetailDialog } from "./AutomationDetailDialog";
import { Panel, Stat } from "./DashboardCards";

export type AutomationHealthData = FunctionReturnType<typeof api.admin.getAutomationHealth>;
type AutomationFailure = AutomationHealthData["recentFailures"][number];

type HealthState = { label: string; className: string };

// The pill sums the numbers up; each state is also spelled out in words, so
// color is never the only signal.
function describeHealth(health: AutomationHealthData): HealthState {
  if (health.failedCount > 0) {
    return {
      label: "Needs attention",
      className: "border-error-container bg-error-container text-on-error-container",
    };
  }
  if (health.queuedCount > 0) {
    return { label: "Retrying", className: "border-in-use-line bg-in-use-bg text-in-use-fg" };
  }
  if (health.failedAttemptCount > 0) {
    return { label: "Recovered", className: "border-line bg-muted text-ink-muted" };
  }
  return {
    label: "Healthy",
    className: "border-available-line bg-available-bg text-available-fg",
  };
}

function describeFailureReason(failure: AutomationFailure): string {
  return failure.httpStatus === null
    ? AUTOMATION_FAILURE_REASON_LABELS[failure.reason]
    : `HTTP ${failure.httpStatus}`;
}

// Each card opens the rows behind its number (admin.listAutomationDetails).
const HEALTH_STATS: { kind: AutomationDetailKind; label: string; hint?: string }[] = [
  { kind: "delivered", label: "Delivered" },
  { kind: "queued", label: "Queued", hint: "Waiting for a retry" },
  { kind: "failed", label: "Failed", hint: "Gave up after retries" },
  { kind: "failed_attempts", label: "Failed attempts" },
  { kind: "reminders_today", label: "Reminders today" },
  { kind: "reminders_tomorrow", label: "Reminders tomorrow", hint: "Due on the next run" },
];

const HEALTH_STAT_FIELDS = {
  delivered: "deliveredCount",
  queued: "queuedCount",
  failed: "failedCount",
  failed_attempts: "failedAttemptCount",
  reminders_today: "remindersSentToday",
  reminders_tomorrow: "remindersDueTomorrow",
} as const satisfies Record<AutomationDetailKind, keyof AutomationHealthData>;

type AutomationHealthProps = { today: string; windowLabel: string };

export function AutomationHealth({ today, windowLabel }: AutomationHealthProps) {
  const [openKind, setOpenKind] = useState<AutomationDetailKind | null>(null);
  const health = useQuery(api.admin.getAutomationHealth, {
    today,
    timezoneOffsetMinutes: new Date().getTimezoneOffset(),
  });

  if (health === undefined) {
    return (
      <p className="text-sm text-ink-subtle" aria-live="polite">
        Loading automation health…
      </p>
    );
  }

  const state = describeHealth(health);

  return (
    <div className="grid gap-6 lg:grid-cols-3">
      <div className="lg:col-span-2">
        <Panel
          title="Automation health"
          subtitle={windowLabel}
          aside={
            <span
              className={`shrink-0 rounded-full border px-2.5 py-0.5 text-xs font-medium ${state.className}`}
            >
              {state.label}
            </span>
          }
        >
          {health.isTruncated && (
            <p className="mb-3 rounded-xl border border-in-use-line bg-in-use-bg px-4 py-3 text-sm text-in-use-fg">
              Only the latest {AUTOMATION_HEALTH_ROWS_LIMIT} records are included, so these numbers
              undercount.
            </p>
          )}
          <div className="grid gap-3 sm:grid-cols-3">
            {HEALTH_STATS.map(({ kind, label, hint }) => (
              <Stat
                key={kind}
                label={label}
                value={String(health[HEALTH_STAT_FIELDS[kind]])}
                hint={hint}
                onSelect={() => setOpenKind(kind)}
              />
            ))}
          </div>
        </Panel>
      </div>
      <Panel title="Error log" subtitle="Latest failed attempts, newest first">
        <FailureLog failures={health.recentFailures} />
      </Panel>
      {openKind !== null && (
        <AutomationDetailDialog kind={openKind} today={today} onClose={() => setOpenKind(null)} />
      )}
    </div>
  );
}

function FailureLog({ failures }: { failures: AutomationFailure[] }) {
  const now = useNow();

  if (failures.length === 0) {
    return <p className="text-sm text-ink-subtle">No errors recorded.</p>;
  }

  return (
    <ul aria-label="Failed automation attempts" className="space-y-3">
      {failures.map((failure) => (
        <li key={failure._id} className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <p className="truncate text-sm font-medium text-ink">
              {AUTOMATION_EVENT_TYPE_LABELS[failure.type]} · attempt {failure.attempt} ·{" "}
              {failure.willRetry ? "retrying" : "not retried"}
            </p>
            <p className="truncate text-xs text-ink-subtle">
              <span className="text-error">{describeFailureReason(failure)}</span>
              {" · "}
              {failure.toolName ?? "Removed tool"}
            </p>
          </div>
          <time
            dateTime={new Date(failure.failedAt).toISOString()}
            title={formatTimestampDate(failure.failedAt)}
            className="shrink-0 text-xs text-ink-subtle"
          >
            {now === null
              ? formatTimestampDate(failure.failedAt)
              : formatRelativeTime(failure.failedAt, now)}
          </time>
        </li>
      ))}
    </ul>
  );
}
