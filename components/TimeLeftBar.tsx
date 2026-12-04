import { countDaysInclusive } from "@/convex/lib/dates";
import { computeTimeLeft, describeCountdown, type BorrowedLoanTiming } from "@/lib/loan-lifecycle";

// How urgent a running loan is; drives every color of the borrower's card.
export type CountdownTone = "on_track" | "due_soon" | "overdue";

const LABEL_STYLES: Record<CountdownTone, string> = {
  on_track: "text-primary",
  due_soon: "text-in-use-fg",
  overdue: "text-error",
};

const TRACK_STYLES: Record<CountdownTone, string> = {
  on_track: "bg-line",
  due_soon: "bg-line",
  overdue: "border border-error/30 bg-error-container",
};

const FILL_STYLES: Record<CountdownTone, string> = {
  on_track: "bg-primary",
  due_soon: "bg-in-use-fg",
  overdue: "bg-error",
};

type TimeLeftBarProps = {
  startDate: string;
  endDate: string;
  today: string;
  timing: BorrowedLoanTiming;
  tone: CountdownTone;
};

// The borrower's countdown: full on the first day, emptying day by day, and
// an empty red track once the tool is late. The days are spelled out next to
// the bar, so color is never the only signal.
export function TimeLeftBar({ startDate, endDate, today, timing, tone }: TimeLeftBarProps) {
  const percent = Math.round(computeTimeLeft(startDate, endDate, today) * 100);
  const label = describeCountdown(timing, countDaysInclusive(startDate, endDate));

  return (
    <div className="border-t border-muted pt-3">
      <p
        className={`mb-2 inline-flex items-center gap-1.5 text-xs font-semibold ${LABEL_STYLES[tone]}`}
      >
        {tone === "overdue" ? <AlertIcon /> : <ClockIcon />}
        {label}
      </p>
      <div
        role="progressbar"
        aria-label="Time left"
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={percent}
        aria-valuetext={label}
        className={`h-2 w-full overflow-hidden rounded-full ${TRACK_STYLES[tone]}`}
      >
        <div
          data-testid="time-left-fill"
          className={`h-full rounded-full transition-[width] duration-300 ease-out ${FILL_STYLES[tone]}`}
          style={{ width: `${percent}%` }}
        />
      </div>
    </div>
  );
}

function ClockIcon() {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      className="size-3.5"
    >
      <circle cx="12" cy="12" r="10" />
      <path d="M12 6v6l4 2" />
    </svg>
  );
}

function AlertIcon() {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      className="size-3.5"
    >
      <circle cx="12" cy="12" r="10" />
      <path d="M12 8v4M12 16h.01" />
    </svg>
  );
}
