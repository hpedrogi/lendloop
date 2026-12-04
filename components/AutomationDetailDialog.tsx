"use client";

import { useQuery } from "convex/react";
import { useEffect, useId, useRef } from "react";
import { api } from "@/convex/_generated/api";
import {
  AUTOMATION_DETAILS_LIMIT,
  type AutomationDetailKind,
  type AutomationDetailOutcome,
} from "@/convex/lib/constants";
import {
  AUTOMATION_DETAIL_EMPTY_MESSAGES,
  AUTOMATION_DETAIL_TITLES,
  AUTOMATION_OUTCOME_LABELS,
  describeFailure,
  describeMessage,
  describeTrigger,
  type AutomationDetail,
} from "@/lib/automation-details";
import { formatLocalIsoDate, formatTimestampDate } from "@/lib/local-date";
import { formatRelativeTime } from "@/lib/relative-time";
import { useNow } from "@/lib/use-now";

const OUTCOME_BADGE_STYLES: Record<AutomationDetailOutcome, string> = {
  sent: "border-available-line bg-available-bg text-available-fg",
  failed: "border-error-container bg-error-container text-on-error-container",
  queued: "border-in-use-line bg-in-use-bg text-in-use-fg",
  scheduled: "border-line bg-muted text-ink-muted",
};

type AutomationDetailDialogProps = {
  kind: AutomationDetailKind;
  today: string;
  onClose: () => void;
};

export function AutomationDetailDialog({ kind, today, onClose }: AutomationDetailDialogProps) {
  const titleId = useId();
  const dialogRef = useRef<HTMLDialogElement>(null);
  const data = useQuery(api.admin.listAutomationDetails, {
    today,
    timezoneOffsetMinutes: new Date().getTimezoneOffset(),
    kind,
  });
  const title = AUTOMATION_DETAIL_TITLES[kind];

  useEffect(() => {
    dialogRef.current?.showModal();
  }, []);

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby={titleId}
      onClose={onClose}
      className="m-auto w-full max-w-2xl rounded-2xl border border-line bg-card p-0 text-ink shadow-popover backdrop:bg-hero/60"
    >
      <div className="flex max-h-[85vh] flex-col">
        <div className="flex items-start justify-between gap-4 border-b border-line p-6">
          <h2 id={titleId} className="font-serif text-2xl">
            {title}
          </h2>
          <button
            type="button"
            autoFocus
            onClick={() => dialogRef.current?.close()}
            className="focus-ring rounded-full border border-line px-4 py-1.5 text-sm font-medium transition-colors hover:bg-muted"
          >
            Close
          </button>
        </div>
        <div className="space-y-4 overflow-y-auto p-6">
          {data?.isTruncated === true && (
            <p className="rounded-xl border border-in-use-line bg-in-use-bg px-4 py-3 text-sm text-in-use-fg">
              Showing the latest {AUTOMATION_DETAILS_LIMIT} only.
            </p>
          )}
          {data === undefined ? (
            <p className="text-sm text-ink-subtle" aria-live="polite">
              Loading details…
            </p>
          ) : data.items.length === 0 ? (
            <p className="text-sm text-ink-subtle">{AUTOMATION_DETAIL_EMPTY_MESSAGES[kind]}</p>
          ) : (
            <ul className="space-y-3" aria-label={title}>
              {data.items.map((item) => (
                <li key={item.id}>
                  <AutomationDetailCard item={item} />
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>
    </dialog>
  );
}

export function AutomationDetailCard({ item }: { item: AutomationDetail }) {
  const now = useNow();

  return (
    <article className="grid grid-cols-[minmax(0,1fr)_auto] items-start gap-4 rounded-2xl border border-line bg-card p-5 shadow-sm">
      <div className="min-w-0">
        <h3 className="font-serif text-lg text-ink">{describeMessage(item)}</h3>
        <dl className="mt-2 grid grid-cols-[auto_minmax(0,1fr)] gap-x-3 gap-y-1 text-sm">
          <dt className="text-ink-subtle">To</dt>
          <dd className="text-ink">
            {item.recipientName ?? "a former member"}{" "}
            <span className="text-ink-subtle">({item.recipientRole})</span>
          </dd>
          <dt className="text-ink-subtle">Trigger</dt>
          <dd className="text-ink">{describeTrigger(item)}</dd>
          <dt className="text-ink-subtle">Loan</dt>
          <dd className="text-ink">
            {item.toolName ?? "Removed tool"}
            {item.startDate !== null && item.endDate !== null && (
              <>
                {" · "}
                <time dateTime={item.startDate}>{formatLocalIsoDate(item.startDate)}</time>
                {" – "}
                <time dateTime={item.endDate}>{formatLocalIsoDate(item.endDate)}</time>
              </>
            )}
          </dd>
          {item.failure !== null && (
            <>
              <dt className="text-ink-subtle">Error</dt>
              <dd className="text-error">{describeFailure(item.failure)}</dd>
            </>
          )}
        </dl>
      </div>
      <div className="flex flex-col items-end gap-2">
        <span
          className={`shrink-0 rounded-full border px-2.5 py-0.5 text-xs font-medium ${OUTCOME_BADGE_STYLES[item.outcome]}`}
        >
          {AUTOMATION_OUTCOME_LABELS[item.outcome]}
        </span>
        {item.at === null ? (
          <p className="text-xs text-ink-subtle">Next run</p>
        ) : (
          <time
            dateTime={new Date(item.at).toISOString()}
            title={formatTimestampDate(item.at)}
            className="text-xs text-ink-subtle"
          >
            {now === null ? formatTimestampDate(item.at) : formatRelativeTime(item.at, now)}
          </time>
        )}
      </div>
    </article>
  );
}
