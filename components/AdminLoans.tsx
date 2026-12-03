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
import { AdminFilterBar, NoFilterMatches } from "./AdminFilterBar";
import { LoanStatusBadge } from "./LoanStatusBadge";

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
        <ul className="space-y-3" aria-label="All loans">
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

export function LoanRow({ loan }: { loan: AdminLoan }) {
  return (
    <article className="flex flex-wrap items-start justify-between gap-4 rounded-2xl border border-line bg-card p-5 shadow-sm">
      <div>
        {loan.toolCategory !== null && (
          <p className="font-mono text-xs text-ink-subtle uppercase">
            {TOOL_CATEGORY_LABELS[loan.toolCategory]}
          </p>
        )}
        <h3 className="mt-1 font-serif text-lg text-ink">{loan.toolName ?? "Removed tool"}</h3>
        <p className="mt-1 text-sm text-ink-muted">
          {loan.borrowerName ?? "a former member"} borrowing from{" "}
          {loan.lenderName ?? "a former member"} ·{" "}
          <time dateTime={loan.startDate}>{formatLocalIsoDate(loan.startDate)}</time>
          {" – "}
          <time dateTime={loan.endDate}>{formatLocalIsoDate(loan.endDate)}</time>
        </p>
      </div>
      <div className="flex flex-col items-end gap-2">
        <LoanStatusBadge status={loan.status} />
        <p className="text-xs text-ink-subtle">
          Requested{" "}
          <time dateTime={new Date(loan.requestedAt).toISOString()}>
            {formatTimestampDate(loan.requestedAt)}
          </time>
        </p>
      </div>
    </article>
  );
}
