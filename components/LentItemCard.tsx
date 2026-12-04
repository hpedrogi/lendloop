"use client";

import type { FunctionReturnType } from "convex/server";
import type { ComponentType } from "react";
import type { api } from "@/convex/_generated/api";
import { TOOL_CATEGORY_LABELS } from "@/convex/lib/constants";
import type { LifecycleStep } from "@/convex/lib/lifecycle";
import { formatLocalIsoDate, formatTimestampDate } from "@/lib/local-date";
import {
  describeStepStatus,
  getLoanStanding,
  LIFECYCLE_STEP_LABELS,
  LOAN_STANDING_LABELS,
  type LoanStanding,
} from "@/lib/loan-lifecycle";
import { formatRelativeTime } from "@/lib/relative-time";
import { useNow } from "@/lib/use-now";
import { AlarmIcon, BellIcon, CalendarIcon } from "./HomeIcons";
import { LoanProgress } from "./LoanProgress";
import { ToolCover } from "./ToolCover";

export type LentItem = FunctionReturnType<typeof api.loans.listMyLentItems>[number];

const STANDING_STYLES: Record<LoanStanding, string> = {
  on_track: "border-available-line bg-available-bg text-available-fg",
  due_soon: "border-in-use-line bg-in-use-bg text-in-use-fg",
  overdue: "border-error-container bg-error-container text-on-error-container",
};

const STEP_ICON_STYLES: Record<LifecycleStep["status"], string> = {
  sent: "bg-available-bg text-available-fg ring-available-line",
  failed: "bg-error-container text-on-error-container ring-error-container",
  pending: "bg-muted text-ink-subtle ring-line",
  skipped: "bg-muted text-ink-subtle ring-line",
};

type LentItemCardProps = {
  item: LentItem;
  // The viewer's local day, so the progress bar and standing match their calendar.
  today: string;
  onReturn: (item: LentItem) => void;
};

export function LentItemCard({ item, today, onReturn }: LentItemCardProps) {
  const toolName = item.toolName ?? "Removed tool";
  const standing = getLoanStanding(item.endDate, today);
  const dueLabel = `Due ${formatLocalIsoDate(item.endDate)}`;

  return (
    <article className="space-y-5 rounded-2xl border border-line bg-card p-5 shadow-sm">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="flex min-w-0 items-start gap-4">
          <div className="w-20 shrink-0 overflow-hidden rounded-xl sm:w-24">
            <ToolCover
              toolName={toolName}
              imageUrl={item.toolImageUrl}
              heightClass="h-20 sm:h-24"
              sizes="96px"
            />
          </div>
          <div className="min-w-0">
            {item.toolCategory !== null && (
              <p className="font-mono text-xs text-ink-subtle uppercase">
                {TOOL_CATEGORY_LABELS[item.toolCategory]}
              </p>
            )}
            <h3 className="mt-1 font-serif text-lg text-ink">{toolName}</h3>
            <p className="mt-1 text-sm text-ink-muted">
              {item.borrowerName ?? "A former member"} · since{" "}
              <time dateTime={item.startDate}>{formatLocalIsoDate(item.startDate)}</time>
            </p>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <span className="rounded-full border border-line bg-muted px-3 py-1 text-xs font-medium text-ink-muted">
            {dueLabel}
          </span>
          <button
            type="button"
            onClick={() => onReturn(item)}
            aria-label={`Mark ${toolName} returned`}
            className="focus-ring rounded-full bg-primary px-4 py-2 text-xs font-semibold text-on-primary transition hover:bg-primary-hover active:scale-95"
          >
            Mark returned
          </button>
        </div>
      </div>

      <LoanProgress
        startDate={item.startDate}
        endDate={item.endDate}
        today={today}
        dueLabel={dueLabel}
      />

      <section
        aria-label="Automation"
        className="space-y-4 rounded-xl border border-line bg-canvas p-4"
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <LastNotified lifecycle={item.lifecycle} />
          <span
            className={`rounded-full border px-2.5 py-0.5 text-xs font-medium ${STANDING_STYLES[standing]}`}
          >
            {LOAN_STANDING_LABELS[standing]}
          </span>
        </div>
        <ol aria-label="Notification lifecycle" className="grid gap-4 sm:grid-cols-5">
          {item.lifecycle.map((step, index) => (
            <LifecycleStepItem
              key={step.step}
              step={step}
              isLast={index === item.lifecycle.length - 1}
            />
          ))}
        </ol>
      </section>
    </article>
  );
}

function LastNotified({ lifecycle }: { lifecycle: LifecycleStep[] }) {
  const now = useNow();
  const sentTimes = lifecycle.flatMap((step) =>
    step.status === "sent" && step.at !== null ? [step.at] : [],
  );
  const latest = sentTimes.length === 0 ? null : Math.max(...sentTimes);

  return (
    <p className="text-xs text-ink-subtle">
      Automation ·{" "}
      {latest === null ? (
        "Nothing sent yet"
      ) : (
        <>
          Last notified{" "}
          <time dateTime={new Date(latest).toISOString()} title={formatTimestampDate(latest)}>
            {now === null ? formatTimestampDate(latest) : formatRelativeTime(latest, now)}
          </time>
        </>
      )}
    </p>
  );
}

const STEP_ICONS: Record<LifecycleStep["step"], ComponentType> = {
  request_received: BellIcon,
  request_approved: BellIcon,
  loan_started: CalendarIcon,
  due_soon_reminder: AlarmIcon,
  overdue_reminder: AlarmIcon,
};

function LifecycleStepItem({ step, isLast }: { step: LifecycleStep; isLast: boolean }) {
  const StepIcon = STEP_ICONS[step.step];
  const statusLabel = describeStepStatus(step);

  return (
    <li className="space-y-2">
      <div className="flex items-center gap-2">
        <span
          aria-hidden="true"
          className={`flex size-8 shrink-0 items-center justify-center rounded-full ring-1 ${STEP_ICON_STYLES[step.status]}`}
        >
          <StepIcon />
        </span>
        {!isLast && <span aria-hidden="true" className="hidden h-px flex-1 bg-line sm:block" />}
      </div>
      <div>
        <p className="text-sm font-medium text-ink">{LIFECYCLE_STEP_LABELS[step.step]}</p>
        <p className={`text-xs ${step.status === "failed" ? "text-error" : "text-ink-subtle"}`}>
          <StepDetail step={step} statusLabel={statusLabel} />
        </p>
      </div>
    </li>
  );
}

// The status is always spelled out, so color is never the only signal.
function StepDetail({ step, statusLabel }: { step: LifecycleStep; statusLabel: string }) {
  if (step.at !== null) {
    return (
      <>
        {statusLabel}{" "}
        <time dateTime={new Date(step.at).toISOString()}>{formatTimestampDate(step.at)}</time>
        {/* A sent overdue reminder repeats: say when the next one goes out. */}
        {step.status === "sent" && step.scheduledFor !== null && (
          <>
            {" · Next "}
            <time dateTime={step.scheduledFor}>{formatLocalIsoDate(step.scheduledFor)}</time>
          </>
        )}
      </>
    );
  }
  if (step.scheduledFor !== null) {
    return (
      <>
        {statusLabel}{" "}
        <time dateTime={step.scheduledFor}>{formatLocalIsoDate(step.scheduledFor)}</time>
      </>
    );
  }
  return <>{statusLabel}</>;
}
