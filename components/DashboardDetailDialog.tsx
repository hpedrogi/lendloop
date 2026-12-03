"use client";

import { useQuery } from "convex/react";
import type { FunctionArgs, FunctionReturnType } from "convex/server";
import { useEffect, useId, useRef } from "react";
import { api } from "@/convex/_generated/api";
import { ADMIN_LOANS_LIMIT } from "@/convex/lib/constants";
import { formatLocalIsoDate } from "@/lib/local-date";
import { LoanRow } from "./AdminLoans";

export type DashboardDetail = FunctionArgs<typeof api.admin.listDashboardLoans>["detail"];
export type DashboardDetailData = FunctionReturnType<typeof api.admin.listDashboardLoans>;

function describeDetail(detail: DashboardDetail): { title: string; emptyMessage: string } {
  switch (detail.kind) {
    case "pending":
      return { title: "Pending requests", emptyMessage: "No pending requests." };
    case "active":
      return { title: "Active loans", emptyMessage: "No active loans." };
    case "overdue":
      return { title: "Overdue loans", emptyMessage: "No overdue loans." };
    case "requested_on":
      return {
        title: `Requests on ${formatLocalIsoDate(detail.date)}`,
        emptyMessage: "No requests on this day.",
      };
  }
}

type DashboardDetailDialogProps = {
  detail: DashboardDetail;
  today: string;
  onClose: () => void;
};

export function DashboardDetailDialog({ detail, today, onClose }: DashboardDetailDialogProps) {
  const titleId = useId();
  const dialogRef = useRef<HTMLDialogElement>(null);
  const data = useQuery(api.admin.listDashboardLoans, {
    today,
    timezoneOffsetMinutes: new Date().getTimezoneOffset(),
    detail,
  });
  const { title, emptyMessage } = describeDetail(detail);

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
              Showing the first {ADMIN_LOANS_LIMIT} loans only.
            </p>
          )}
          {data === undefined ? (
            <p className="text-sm text-ink-subtle" aria-live="polite">
              Loading loans…
            </p>
          ) : data.loans.length === 0 ? (
            <p className="text-sm text-ink-subtle">{emptyMessage}</p>
          ) : (
            <ul className="space-y-3" aria-label={title}>
              {data.loans.map((loan) => (
                <li key={loan._id}>
                  <LoanRow loan={loan} />
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>
    </dialog>
  );
}
