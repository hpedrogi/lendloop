"use client";

import { useMutation } from "convex/react";
import { useEffect, useId, useRef, useState, type FormEvent } from "react";
import { api } from "@/convex/_generated/api";
import { createBorrowRequestSchema, type BorrowRequestInput } from "@/lib/borrow-request-schema";
import { getErrorCode, getErrorMessage } from "@/lib/errors";
import { FIELD_CLASS, LABEL_CLASS } from "@/lib/form-styles";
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
      console.error(JSON.stringify({ event: "loan_request_failed", code: getErrorCode(error) }));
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
        <div className="grid grid-cols-2 gap-3">
          <DateField
            id={`${id}-start`}
            label="Start date"
            value={range.startDate}
            min={today}
            error={fieldErrors.startDate}
            onChange={(startDate) => setRange((current) => ({ ...current, startDate }))}
          />
          <DateField
            id={`${id}-end`}
            label="End date"
            value={range.endDate}
            min={range.startDate || today}
            error={fieldErrors.endDate}
            onChange={(endDate) => setRange((current) => ({ ...current, endDate }))}
          />
        </div>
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

function DateField({
  id,
  label,
  value,
  min,
  error,
  onChange,
}: {
  id: string;
  label: string;
  value: string;
  min: string;
  error: string | undefined;
  onChange: (value: string) => void;
}) {
  const errorId = `${id}-error`;
  return (
    <div>
      <label htmlFor={id} className={LABEL_CLASS}>
        {label}
      </label>
      <input
        id={id}
        type="date"
        required
        value={value}
        min={min}
        onChange={(event) => onChange(event.target.value)}
        aria-invalid={error !== undefined || undefined}
        aria-describedby={error !== undefined ? errorId : undefined}
        className={FIELD_CLASS}
      />
      {error !== undefined && (
        <p id={errorId} className="mt-1 text-xs text-error">
          {error}
        </p>
      )}
    </div>
  );
}
