"use client";

import type { LoanActivity as LoanActivityEntry } from "@/convex/lib/activity";
import { formatTimestampDate } from "@/lib/local-date";
import { describeActivity } from "@/lib/loan-activity";
import { formatRelativeTime } from "@/lib/relative-time";
import { useNow } from "@/lib/use-now";

export type LoanActivityItem = LoanActivityEntry;

// What n8n did for this loan, newest first. "failed" is spelled out in the
// text, so the warning color is never the only signal.
export function LoanActivity({ activity }: { activity: LoanActivityItem[] }) {
  const now = useNow();
  if (activity.length === 0) {
    return null;
  }

  return (
    <ul aria-label="Automation activity" className="mt-3 space-y-1">
      {activity.map((item) => (
        <li
          key={`${item.type}-${item.at}`}
          className={`flex items-center gap-1.5 text-xs ${
            item.status === "failed" ? "text-error" : "text-ink-subtle"
          }`}
        >
          <span aria-hidden="true">{item.status === "failed" ? "⚠" : "🔔"}</span>
          <span>
            {describeActivity(item)}{" "}
            <time dateTime={new Date(item.at).toISOString()} title={formatTimestampDate(item.at)}>
              {now === null ? formatTimestampDate(item.at) : formatRelativeTime(item.at, now)}
            </time>
          </span>
        </li>
      ))}
    </ul>
  );
}
