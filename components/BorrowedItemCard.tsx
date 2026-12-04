"use client";

import type { ReactNode } from "react";
import { TOOL_CATEGORY_LABELS } from "@/convex/lib/constants";
import {
  describeBorrowedLoanTiming,
  getBorrowedLoanTiming,
  getLoanStanding,
  type BorrowedLoanTiming,
} from "@/lib/loan-lifecycle";
import { formatLocalIsoDate, formatTimestampDate } from "@/lib/local-date";
import type { MyRequest } from "./MyRequestsList";
import { TimeLeftBar, type CountdownTone } from "./TimeLeftBar";
import { ToolCover } from "./ToolCover";
import { TrustedLenderBadge } from "./TrustedLenderBadge";

type CardTone = CountdownTone | "upcoming";

const BADGE_STYLES: Record<CardTone, string> = {
  upcoming: "border-line bg-muted text-ink-muted",
  on_track: "border-available-line bg-available-bg text-available-fg",
  due_soon: "border-in-use-line bg-in-use-bg text-in-use-fg",
  overdue: "border-error/30 bg-error-container text-on-error-container",
};

const BADGE_DOT_STYLES: Record<CardTone, string> = {
  upcoming: "bg-ink-subtle",
  on_track: "bg-available-fg",
  due_soon: "bg-in-use-fg",
  overdue: "bg-error",
};

// Same thresholds as the lender's view, so both sides see the same urgency.
function getCardTone(timing: BorrowedLoanTiming, endDate: string, today: string): CardTone {
  if (timing.kind === "upcoming") {
    return "upcoming";
  }
  return getLoanStanding(endDate, today);
}

type BorrowedItemCardProps = {
  item: MyRequest;
  // The viewer's local day, so the countdown matches their calendar.
  today: string;
};

// An approved loan from the borrower's side: when it was approved, when it
// starts or started, and how long until it is due back.
export function BorrowedItemCard({ item, today }: BorrowedItemCardProps) {
  const toolName = item.toolName ?? "Removed tool";
  const timing = getBorrowedLoanTiming(item.startDate, item.endDate, today);
  const tone = getCardTone(timing, item.endDate, today);

  return (
    <article
      className={`space-y-4 rounded-2xl border bg-card p-5 shadow-sm ${
        tone === "overdue" ? "border-error/40" : "border-line"
      }`}
    >
      <div className="flex items-start gap-4">
        <div className="w-20 shrink-0 overflow-hidden rounded-xl sm:w-24">
          <ToolCover
            toolName={toolName}
            imageUrl={item.toolImageUrl}
            heightClass="h-20 sm:h-24"
            sizes="96px"
          />
        </div>
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="min-w-0">
              {item.toolCategory !== null && (
                <p className="font-mono text-xs text-ink-subtle uppercase">
                  {TOOL_CATEGORY_LABELS[item.toolCategory]}
                </p>
              )}
              <h3 className="mt-1 font-serif text-lg break-words text-ink">{toolName}</h3>
            </div>
            <span
              className={`inline-flex shrink-0 items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-medium whitespace-nowrap ${BADGE_STYLES[tone]}`}
            >
              <span
                aria-hidden="true"
                className={`size-1.5 rounded-full ${BADGE_DOT_STYLES[tone]}`}
              />
              {describeBorrowedLoanTiming(timing)}
            </span>
          </div>
          {item.isLenderTrusted && (
            <div className="mt-2">
              <TrustedLenderBadge />
            </div>
          )}
          <LoanDates item={item} tone={tone} />
        </div>
      </div>

      {tone !== "upcoming" && (
        <TimeLeftBar
          startDate={item.startDate}
          endDate={item.endDate}
          today={today}
          timing={timing}
          tone={tone}
        />
      )}
    </article>
  );
}

function LoanDates({ item, tone }: { item: MyRequest; tone: CardTone }) {
  return (
    <ul aria-label="Loan dates" className="mt-3 grid grid-cols-2 gap-3 text-sm sm:grid-cols-3">
      {item.approvedAt !== null && (
        <DateEntry label="Approved">
          <time dateTime={new Date(item.approvedAt).toISOString()}>
            {formatTimestampDate(item.approvedAt)}
          </time>
        </DateEntry>
      )}
      <DateEntry label={tone === "upcoming" ? "Starts" : "Started"}>
        <time dateTime={item.startDate}>{formatLocalIsoDate(item.startDate)}</time>
      </DateEntry>
      <DateEntry label="Due" isAlert={tone === "overdue"}>
        <time dateTime={item.endDate}>{formatLocalIsoDate(item.endDate)}</time>
      </DateEntry>
    </ul>
  );
}

function DateEntry({
  label,
  isAlert = false,
  children,
}: {
  label: string;
  isAlert?: boolean;
  children: ReactNode;
}) {
  return (
    <li>
      <p className="text-xs text-ink-subtle">{label}</p>
      <p className={`font-semibold ${isAlert ? "text-error" : "text-ink"}`}>{children}</p>
    </li>
  );
}
