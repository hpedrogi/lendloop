"use client";

import { useQuery } from "convex/react";
import { useEffect, useId, useRef } from "react";
import { api } from "@/convex/_generated/api";
import type { Id } from "@/convex/_generated/dataModel";
import { LOAN_AUTOMATION_LIMIT } from "@/convex/lib/constants";
import { AutomationDetailCard } from "./AutomationDetailDialog";

type LoanNotificationsDialogProps = {
  loanId: Id<"loans">;
  toolName: string;
  onClose: () => void;
};

// The full automation history of one loan. It lives in a dialog so a loan
// with many reminders never stretches its card in the list.
export function LoanNotificationsDialog({
  loanId,
  toolName,
  onClose,
}: LoanNotificationsDialogProps) {
  const titleId = useId();
  const dialogRef = useRef<HTMLDialogElement>(null);
  const data = useQuery(api.admin.listLoanAutomation, { loanId });
  const title = `Notifications · ${toolName}`;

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
          <h2 id={titleId} className="font-serif text-2xl break-words">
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
              Showing the latest {LOAN_AUTOMATION_LIMIT} only.
            </p>
          )}
          {data === undefined ? (
            <p className="text-sm text-ink-subtle" aria-live="polite">
              Loading notifications…
            </p>
          ) : data.items.length === 0 ? (
            <p className="text-sm text-ink-subtle">No notifications for this loan yet.</p>
          ) : (
            <ul className="space-y-3" aria-label="Loan notifications">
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
