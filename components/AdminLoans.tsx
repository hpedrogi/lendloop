"use client";

import { useQuery } from "convex/react";
import { useId, useState } from "react";
import { api } from "@/convex/_generated/api";
import {
  LOAN_STATUSES,
  LOAN_STATUS_LABELS,
  TOOL_CATEGORY_LABELS,
  type LoanStatus,
} from "@/convex/lib/constants";
import { filterLoans, type AdminLoan } from "@/lib/admin-filters";
import { FIELD_CLASS, LABEL_CLASS } from "@/lib/form-styles";
import { formatLocalIsoDate, formatTimestampDate } from "@/lib/local-date";
import { describeActivity } from "@/lib/loan-activity";
import { formatRelativeTime } from "@/lib/relative-time";
import { useNow } from "@/lib/use-now";
import { AdminFilterBar, NoFilterMatches } from "./AdminFilterBar";
import { BellIcon } from "./HomeIcons";
import { LoanNotificationsDialog } from "./LoanNotificationsDialog";
import { LoanStatusBadge } from "./LoanStatusBadge";
import { ToolCover } from "./ToolCover";

function isLoanStatus(value: string): value is LoanStatus {
  return (LOAN_STATUSES as readonly string[]).includes(value);
}

export function AdminLoans() {
  const id = useId();
  // Status filters on the server through its index; the text search narrows
  // the returned page on the client, like the other admin tabs.
  const [status, setStatus] = useState<LoanStatus | "">("");
  const [query, setQuery] = useState("");
  const loans = useQuery(api.admin.listAllLoans, status === "" ? {} : { status });

  if (loans === undefined) {
    return (
      <p className="text-sm text-ink-subtle" aria-live="polite">
        Loading loans…
      </p>
    );
  }

  const isFiltered = status !== "" || query.trim() !== "";
  if (loans.length === 0 && !isFiltered) {
    return (
      <p className="rounded-2xl border border-dashed border-line-strong bg-card px-6 py-10 text-center text-sm text-ink-subtle">
        No loans yet.
      </p>
    );
  }

  const visibleLoans = filterLoans(loans, query);

  return (
    <div className="space-y-4">
      <AdminFilterBar
        label="Filter loans"
        shownCount={visibleLoans.length}
        totalCount={loans.length}
        noun="loans"
        canClear={isFiltered}
        onClear={() => {
          setStatus("");
          setQuery("");
        }}
      >
        <div className="sm:col-span-2">
          <label htmlFor={`${id}-query`} className={LABEL_CLASS}>
            Search by tool or member
          </label>
          <input
            id={`${id}-query`}
            type="search"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="e.g. tent or Ana"
            className={FIELD_CLASS}
          />
        </div>
        <div>
          <label htmlFor={`${id}-status`} className={LABEL_CLASS}>
            Status
          </label>
          <select
            id={`${id}-status`}
            value={status}
            onChange={(event) => {
              const { value } = event.target;
              setStatus(isLoanStatus(value) ? value : "");
            }}
            className={FIELD_CLASS}
          >
            <option value="">All statuses</option>
            {LOAN_STATUSES.map((loanStatus) => (
              <option key={loanStatus} value={loanStatus}>
                {LOAN_STATUS_LABELS[loanStatus]}
              </option>
            ))}
          </select>
        </div>
      </AdminFilterBar>
      {visibleLoans.length === 0 ? (
        <NoFilterMatches noun="loans" />
      ) : (
        <ul className="grid gap-4 lg:grid-cols-2" aria-label="All loans">
          {visibleLoans.map((loan) => (
            <li key={loan._id}>
              <LoanRow loan={loan} />
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

// Same shape as the lender's request cards (cover, tool, status, people,
// dates, latest notification), without the actions: admins review loans, they do not
// decide them. The footer is pinned to the bottom so cards in a row line up.
export function LoanRow({ loan }: { loan: AdminLoan }) {
  const toolName = loan.toolName ?? "Removed tool";
  return (
    <article className="flex h-full flex-col gap-4 rounded-2xl border border-line bg-card p-5 shadow-sm">
      <div className="flex items-start gap-4">
        <div className="w-20 shrink-0 overflow-hidden rounded-xl sm:w-24">
          <ToolCover
            toolName={toolName}
            imageUrl={loan.toolImageUrl}
            heightClass="h-20 sm:h-24"
            sizes="96px"
          />
        </div>
        <div className="min-w-0 flex-1">
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              {loan.toolCategory !== null && (
                <p className="font-mono text-xs text-ink-subtle uppercase">
                  {TOOL_CATEGORY_LABELS[loan.toolCategory]}
                </p>
              )}
              <h3 className="mt-1 font-serif text-lg break-words text-ink">{toolName}</h3>
            </div>
            <LoanStatusBadge status={loan.status} />
          </div>
          <p className="mt-2 text-sm text-ink-muted">
            <span className="font-semibold text-ink">{loan.borrowerName ?? "a former member"}</span>{" "}
            borrowing from{" "}
            <span className="font-semibold text-ink">{loan.lenderName ?? "a former member"}</span>
          </p>
          <p className="mt-1 text-sm text-ink-muted">
            <time dateTime={loan.startDate}>{formatLocalIsoDate(loan.startDate)}</time>
            {" – "}
            <time dateTime={loan.endDate}>{formatLocalIsoDate(loan.endDate)}</time>
          </p>
          <NotificationsButton loan={loan} toolName={toolName} />
        </div>
      </div>
      <p className="mt-auto border-t border-line pt-4 text-xs text-ink-subtle">
        Requested{" "}
        <time dateTime={new Date(loan.requestedAt).toISOString()}>
          {formatTimestampDate(loan.requestedAt)}
        </time>
      </p>
    </article>
  );
}

// One line with the latest event; the full history opens in a dialog, so the
// card keeps its height however many reminders the loan has had.
function NotificationsButton({ loan, toolName }: { loan: AdminLoan; toolName: string }) {
  const [isOpen, setIsOpen] = useState(false);
  const now = useNow();
  // The query returns activity newest first.
  const latest = loan.activity[0];

  if (latest === undefined) {
    return <p className="mt-3 text-xs text-ink-subtle">No notifications yet</p>;
  }

  const when = now === null ? formatTimestampDate(latest.at) : formatRelativeTime(latest.at, now);
  return (
    <>
      <button
        type="button"
        onClick={() => setIsOpen(true)}
        aria-haspopup="dialog"
        className={`focus-ring mt-3 inline-flex max-w-full items-center gap-1.5 rounded-full border border-line px-3 py-1 text-xs transition-colors hover:bg-muted ${
          latest.status === "failed" ? "text-error" : "text-ink-muted"
        }`}
      >
        <BellIcon />
        <span className="truncate">
          {describeActivity(latest)} {when}
        </span>
        <span className="shrink-0 font-semibold text-primary">· View all</span>
      </button>
      {isOpen && (
        <LoanNotificationsDialog
          loanId={loan._id}
          toolName={toolName}
          onClose={() => setIsOpen(false)}
        />
      )}
    </>
  );
}
