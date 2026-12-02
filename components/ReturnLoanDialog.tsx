"use client";

import { useMutation } from "convex/react";
import { useEffect, useId, useRef, useState, type FormEvent } from "react";
import { api } from "@/convex/_generated/api";
import type { Id } from "@/convex/_generated/dataModel";
import { RETURN_COMMENT_MAX_LENGTH, RETURN_RATING_MAX } from "@/convex/lib/constants";
import { getErrorCode, getErrorMessage } from "@/lib/errors";
import { FIELD_CLASS, LABEL_CLASS } from "@/lib/form-styles";
import { returnFormSchema, type ReturnFormValues } from "@/lib/return-form-schema";
import { StarShape } from "./RatingStars";

type ReturnLoanDialogProps = {
  loanId: Id<"loans">;
  toolName: string;
  borrowerName: string;
  onClose: () => void;
  onReturned: (toolName: string) => void;
};

type FieldErrors = Partial<Record<keyof ReturnFormValues, string>>;

const STARS = Array.from({ length: RETURN_RATING_MAX }, (_, index) => index + 1);

export function ReturnLoanDialog({
  loanId,
  toolName,
  borrowerName,
  onClose,
  onReturned,
}: ReturnLoanDialogProps) {
  const id = useId();
  const dialogRef = useRef<HTMLDialogElement>(null);
  const markLoanReturned = useMutation(api.loans.markLoanReturned);
  const [values, setValues] = useState<ReturnFormValues>({ rating: null, comment: "" });
  const [fieldErrors, setFieldErrors] = useState<FieldErrors>({});
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  useEffect(() => {
    dialogRef.current?.showModal();
  }, []);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (isSubmitting) {
      return;
    }
    const parsed = returnFormSchema.safeParse(values);
    if (!parsed.success) {
      const errors: FieldErrors = {};
      for (const issue of parsed.error.issues) {
        const field = issue.path[0] as keyof ReturnFormValues;
        errors[field] ??= issue.message;
      }
      setFieldErrors(errors);
      return;
    }

    setFieldErrors({});
    setSubmitError(null);
    setIsSubmitting(true);
    const { rating, comment } = parsed.data;
    try {
      await markLoanReturned({ loanId, rating, ...(comment.length > 0 ? { comment } : {}) });
      onReturned(toolName);
    } catch (error: unknown) {
      const code = getErrorCode(error);
      const log = JSON.stringify({ event: "loan_return_failed", loanId, code });
      // Known codes are shown in the dialog; only unexpected failures are errors.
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
  const ratingErrorId = `${id}-rating-error`;
  const commentId = `${id}-comment`;
  const commentErrorId = `${commentId}-error`;

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby={titleId}
      onClose={onClose}
      className="m-auto w-full max-w-md rounded-2xl border border-line bg-card p-0 text-ink shadow-popover backdrop:bg-hero/60"
    >
      <form onSubmit={handleSubmit} noValidate className="space-y-5 p-6">
        <div>
          <h2 id={titleId} className="font-serif text-2xl">
            Mark {toolName} as returned
          </h2>
          <p className="mt-2 text-sm text-ink-subtle">
            How did the loan to {borrowerName} go? Future lenders will see your rating and comment.
          </p>
        </div>

        <fieldset
          aria-invalid={fieldErrors.rating !== undefined || undefined}
          aria-describedby={fieldErrors.rating !== undefined ? ratingErrorId : undefined}
        >
          <legend className={LABEL_CLASS}>Rating</legend>
          <div className="flex gap-1">
            {STARS.map((star) => (
              <label
                key={star}
                className="cursor-pointer rounded-md p-0.5 has-focus-visible:ring-2 has-focus-visible:ring-primary"
              >
                <input
                  type="radio"
                  name={`${id}-rating`}
                  value={star}
                  checked={values.rating === star}
                  onChange={() => setValues((current) => ({ ...current, rating: star }))}
                  className="sr-only"
                />
                <span className="sr-only">
                  {star} {star === 1 ? "star" : "stars"}
                </span>
                <StarShape
                  isFilled={values.rating !== null && star <= values.rating}
                  className="size-8"
                />
              </label>
            ))}
          </div>
          {fieldErrors.rating !== undefined && (
            <p id={ratingErrorId} className="mt-1 text-xs text-error">
              {fieldErrors.rating}
            </p>
          )}
        </fieldset>

        <div>
          <label htmlFor={commentId} className={LABEL_CLASS}>
            Comment (optional)
          </label>
          <textarea
            id={commentId}
            value={values.comment}
            rows={3}
            maxLength={RETURN_COMMENT_MAX_LENGTH}
            aria-invalid={fieldErrors.comment !== undefined || undefined}
            aria-describedby={fieldErrors.comment !== undefined ? commentErrorId : undefined}
            onChange={(event) =>
              setValues((current) => ({ ...current, comment: event.target.value }))
            }
            className={`${FIELD_CLASS} h-auto py-2`}
          />
          {fieldErrors.comment !== undefined && (
            <p id={commentErrorId} className="mt-1 text-xs text-error">
              {fieldErrors.comment}
            </p>
          )}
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
            {isSubmitting ? "Saving…" : "Save and mark as returned"}
          </button>
        </div>
      </form>
    </dialog>
  );
}
