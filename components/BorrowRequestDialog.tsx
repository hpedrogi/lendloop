"use client";

import { DayPicker, labelDayButton, type DateRange, type Matcher } from "@daypicker/react";
import { useMutation, useQuery } from "convex/react";
import { useEffect, useId, useRef, useState, type FormEvent } from "react";
import { api } from "@/convex/_generated/api";
import { createBorrowRequestSchema, type BorrowRequestInput } from "@/lib/borrow-request-schema";
import { getErrorCode, getErrorMessage } from "@/lib/errors";
import { formatLocalIsoDate, fromLocalIsoDate, toLocalIsoDate } from "@/lib/local-date";
import type { CatalogTool } from "@/lib/tool-filters";

type FieldErrors = Partial<Record<keyof BorrowRequestInput, string>>;

type BorrowRequestDialogProps = {
  tool: CatalogTool;
  today: string;
  initialRange: BorrowRequestInput;
  onClose: () => void;
  onSuccess: (tool: CatalogTool) => void;
};

// Mounted only while open (the parent keys it by tool), so every opening
// starts from a clean form.
export function BorrowRequestDialog({
  tool,
  today,
  initialRange,
  onClose,
  onSuccess,
}: BorrowRequestDialogProps) {
  const id = useId();
  const dialogRef = useRef<HTMLDialogElement>(null);
  const requestLoan = useMutation(api.loans.requestLoan);
  const bookedRanges = useQuery(api.loans.listBookedRanges, { toolId: tool._id, from: today });
  const [range, setRange] = useState<BorrowRequestInput>(initialRange);
  const [fieldErrors, setFieldErrors] = useState<FieldErrors>({});
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  // showModal gives focus trapping, Escape to close and an inert background
  // for free, which a hand-made overlay would have to reimplement.
  useEffect(() => {
    dialogRef.current?.showModal();
  }, []);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (isSubmitting) {
      return;
    }
    const parsed = createBorrowRequestSchema(today).safeParse(range);
    if (!parsed.success) {
      const errors: FieldErrors = {};
      for (const issue of parsed.error.issues) {
        const field = issue.path[0];
        if ((field === "startDate" || field === "endDate") && errors[field] === undefined) {
          errors[field] = issue.message;
        }
      }
      setFieldErrors(errors);
      return;
    }

    setFieldErrors({});
    setSubmitError(null);
    setIsSubmitting(true);
    try {
      await requestLoan({ toolId: tool._id, ...parsed.data });
      onSuccess(tool);
    } catch (error: unknown) {
      const code = getErrorCode(error);
      const log = JSON.stringify({ event: "loan_request_failed", code });
      // A known code is a business rule the user can act on (e.g. booked
      // dates) and is already shown in the dialog; only unexpected failures
      // are errors worth surfacing in the console.
      if (code === null) {
        console.error(log);
      } else {
        console.warn(log);
      }
      setSubmitError(getErrorMessage(error));
      setIsSubmitting(false);
    }
  }

  const titleId = `${id}-title`;

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby={titleId}
      onClose={onClose}
      className="m-auto w-full max-w-md rounded-2xl border border-line bg-card p-0 text-ink shadow-popover backdrop:bg-hero/60"
    >
      <form onSubmit={handleSubmit} noValidate className="space-y-5 p-6">
        <div>
          <p className="font-mono text-xs text-primary uppercase">Request to borrow</p>
          <h2 id={titleId} className="mt-1 font-serif text-2xl">
            Borrow {tool.name}
          </h2>
          <p className="mt-1 text-sm text-ink-subtle">
            The owner will approve or decline your dates.
          </p>
        </div>
        <DateRangeField
          id={`${id}-dates`}
          today={today}
          range={range}
          bookedRanges={bookedRanges}
          error={fieldErrors.startDate ?? fieldErrors.endDate}
          onChange={setRange}
        />
        {submitError !== null && (
          <p
            role="alert"
            className="rounded-lg bg-error-container px-3 py-2 text-sm text-on-error-container"
          >
            {submitError}
          </p>
        )}
        <div className="flex justify-end gap-3">
          <button
            type="button"
            onClick={() => dialogRef.current?.close()}
            className="focus-ring rounded-full border border-line px-5 py-2 text-sm font-medium transition-colors hover:bg-muted"
          >
            Cancel
          </button>
          {/* aria-disabled instead of disabled: a disabled button drops focus. */}
          <button
            type="submit"
            aria-disabled={isSubmitting || undefined}
            className="focus-ring rounded-full bg-primary px-5 py-2 text-sm font-semibold text-on-primary transition hover:bg-primary-hover aria-disabled:cursor-wait aria-disabled:opacity-70"
          >
            {isSubmitting ? "Sending…" : "Send request"}
          </button>
        </div>
      </form>
    </dialog>
  );
}

type BookedRange = { startDate: string; endDate: string };

function toDateRange({ startDate, endDate }: BorrowRequestInput): DateRange | undefined {
  if (startDate === "") {
    return undefined;
  }
  return {
    from: fromLocalIsoDate(startDate),
    to: endDate === "" ? undefined : fromLocalIsoDate(endDate),
  };
}

function DateRangeField({
  id,
  today,
  range,
  bookedRanges,
  error,
  onChange,
}: {
  id: string;
  today: string;
  range: BorrowRequestInput;
  bookedRanges: BookedRange[] | undefined;
  error: string | undefined;
  onChange: (range: BorrowRequestInput) => void;
}) {
  const legendId = `${id}-legend`;
  const errorId = `${id}-error`;
  const booked: Matcher[] = (bookedRanges ?? []).map(({ startDate, endDate }) => ({
    from: fromLocalIsoDate(startDate),
    to: fromLocalIsoDate(endDate),
  }));
  const selected = toDateRange(range);

  return (
    <fieldset aria-describedby={error !== undefined ? errorId : undefined}>
      <legend id={legendId} className="text-sm font-medium text-ink-muted">
        Choose your dates
      </legend>
      <DayPicker
        mode="range"
        // Starting over on a click after a full range is chosen reads as
        // "pick start, then end", instead of silently stretching the range.
        resetOnSelect
        // Booked days cannot be picked, and a range that would cross one
        // resets instead of hiding a conflict the server would reject anyway.
        excludeDisabled
        selected={selected}
        onSelect={(next) =>
          onChange({
            startDate: next?.from === undefined ? "" : toLocalIsoDate(next.from),
            endDate: next?.to === undefined ? "" : toLocalIsoDate(next.to),
          })
        }
        disabled={[{ before: fromLocalIsoDate(today) }, ...booked]}
        modifiers={{ booked }}
        modifiersClassNames={{ booked: "booked-day" }}
        // Color alone does not reach screen reader users.
        labels={{
          labelDayButton: (date, modifiers) =>
            modifiers.booked === true
              ? `${labelDayButton(date, modifiers)}, already booked`
              : labelDayButton(date, modifiers),
        }}
        startMonth={fromLocalIsoDate(today)}
        defaultMonth={selected?.from ?? fromLocalIsoDate(today)}
        aria-labelledby={legendId}
        className="mx-auto mt-2 w-fit"
      />
      <div className="mt-2 flex items-center justify-between gap-3 text-sm">
        <p aria-live="polite">
          {range.startDate === "" ? (
            <span className="text-ink-subtle">Pick a start date.</span>
          ) : (
            <>
              <span className="font-medium">{formatLocalIsoDate(range.startDate)}</span>
              {" → "}
              {range.endDate === "" ? (
                <span className="text-ink-subtle">pick an end date</span>
              ) : (
                <span className="font-medium">{formatLocalIsoDate(range.endDate)}</span>
              )}
            </>
          )}
        </p>
        <p className="flex items-center gap-1.5 text-xs text-ink-subtle">
          <span
            aria-hidden="true"
            className="inline-block size-3 rounded-sm border border-in-use-line bg-in-use-bg"
          />
          {bookedRanges === undefined ? "Checking availability…" : "Booked"}
        </p>
      </div>
      {error !== undefined && (
        <p id={errorId} className="mt-1 text-xs text-error">
          {error}
        </p>
      )}
    </fieldset>
  );
}
