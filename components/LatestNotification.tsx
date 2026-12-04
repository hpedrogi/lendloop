"use client";

import type { LoanActivity } from "@/convex/lib/activity";
import { formatTimestampDate } from "@/lib/local-date";
import { describeActivity, summarizeActivity } from "@/lib/loan-activity";
import { formatRelativeTime } from "@/lib/relative-time";
import { useNow } from "@/lib/use-now";
import { AlarmIcon, BellIcon } from "./HomeIcons";

// Only the most recent automation event, as one short line. The full wording and
// when it happened live in a tooltip that stays in the DOM for screen readers and
// is revealed on hover or keyboard focus.
export function LatestNotification({ activity }: { activity: LoanActivity[] }) {
  const now = useNow();
  // The query returns activity newest first.
  const latest = activity[0];
  if (latest === undefined) {
    return null;
  }

  const isFailed = latest.status === "failed";
  const Icon = latest.type === "request_notification" ? BellIcon : AlarmIcon;
  const when = now === null ? formatTimestampDate(latest.at) : formatRelativeTime(latest.at, now);

  return (
    <p className="mt-3">
      <span
        tabIndex={0}
        className={`group/notification focus-ring relative inline-flex items-center gap-1.5 rounded text-xs ${
          isFailed ? "text-error" : "text-ink-subtle"
        }`}
      >
        <Icon />
        <span aria-hidden="true">{summarizeActivity(latest)}</span>
        <span className="pointer-events-none absolute bottom-full left-0 z-10 mb-1.5 rounded-md bg-ink px-2 py-1 font-semibold whitespace-nowrap text-card opacity-0 shadow transition-opacity group-hover/notification:opacity-100 group-focus-visible/notification:opacity-100 motion-reduce:transition-none">
          {describeActivity(latest)}{" "}
          <time dateTime={new Date(latest.at).toISOString()}>{when}</time>
        </span>
      </span>
    </p>
  );
}
