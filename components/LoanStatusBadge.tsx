import { LOAN_STATUS_LABELS, type LoanStatus } from "@/convex/lib/constants";

const STATUS_BADGE_STYLES: Record<LoanStatus, string> = {
  requested: "border-in-use-line bg-in-use-bg text-in-use-fg",
  approved: "border-available-line bg-available-bg text-available-fg",
  declined: "border-error-container bg-error-container text-on-error-container",
  returned: "border-line bg-muted text-ink-muted",
  cancelled: "border-line bg-muted text-ink-subtle",
};

export function LoanStatusBadge({ status }: { status: LoanStatus }) {
  return (
    <span
      className={`shrink-0 rounded-full border px-2.5 py-0.5 text-xs font-medium ${STATUS_BADGE_STYLES[status]}`}
    >
      {LOAN_STATUS_LABELS[status]}
    </span>
  );
}
