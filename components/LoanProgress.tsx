import { computeLoanProgress } from "@/lib/loan-lifecycle";
import { formatLocalIsoDate } from "@/lib/local-date";

// Loan period from the start to the end date, with a "Today" marker while it runs.
export function LoanProgress({
  startDate,
  endDate,
  today,
  dueLabel,
}: {
  startDate: string;
  endDate: string;
  today: string;
  dueLabel: string;
}) {
  const percent = Math.round(computeLoanProgress(startDate, endDate, today) * 100);
  const isRunning = percent > 0 && percent < 100;

  return (
    <div>
      <div
        role="progressbar"
        aria-label="Loan period"
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={percent}
        aria-valuetext={`${percent}% of the loan period has passed`}
        className="relative h-2 rounded-full bg-muted"
      >
        <div
          className="h-full rounded-full bg-primary-fixed-dim"
          style={{ width: `${percent}%` }}
        />
        {isRunning && (
          <span
            aria-hidden="true"
            className="absolute top-1/2 size-4 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-primary bg-card"
            style={{ left: `${percent}%` }}
          />
        )}
      </div>
      <div className="relative mt-2 flex justify-between text-xs text-ink-subtle">
        <time dateTime={startDate}>{formatLocalIsoDate(startDate)}</time>
        {isRunning && (
          <span
            aria-hidden="true"
            className="absolute -translate-x-1/2 font-semibold text-ink"
            style={{ left: `${percent}%` }}
          >
            Today
          </span>
        )}
        <time dateTime={endDate}>{dueLabel}</time>
      </div>
    </div>
  );
}
