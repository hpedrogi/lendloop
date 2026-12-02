"use client";

import { useQuery } from "convex/react";
import type { FunctionReturnType } from "convex/server";
import { useEffect, useId, useRef } from "react";
import { api } from "@/convex/_generated/api";
import type { Id } from "@/convex/_generated/dataModel";
import { RETURN_RATING_MAX, TOOL_CATEGORY_LABELS } from "@/convex/lib/constants";
import { formatLocalIsoDate, formatTimestampDate } from "@/lib/local-date";
import { LoanStatusBadge } from "./LoanStatusBadge";
import { RatingStars } from "./RatingStars";
import { TrustedLenderBadge } from "./TrustedLenderBadge";

type BorrowerProfile = FunctionReturnType<typeof api.loans.getBorrowerProfile>;

type BorrowerProfileDialogProps = {
  loanId: Id<"loans">;
  // Known from the list, so the title shows while the profile is loading.
  borrowerName: string;
  onClose: () => void;
};

export function BorrowerProfileDialog({
  loanId,
  borrowerName,
  onClose,
}: BorrowerProfileDialogProps) {
  const id = useId();
  const dialogRef = useRef<HTMLDialogElement>(null);
  const profile = useQuery(api.loans.getBorrowerProfile, { loanId });

  useEffect(() => {
    dialogRef.current?.showModal();
  }, []);

  const titleId = `${id}-title`;

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby={titleId}
      onClose={onClose}
      className="m-auto w-full max-w-lg rounded-2xl border border-line bg-card p-0 text-ink shadow-popover backdrop:bg-hero/60"
    >
      <div className="space-y-5 p-6">
        <h2 id={titleId} className="font-serif text-2xl">
          {borrowerName}
        </h2>
        {profile === undefined ? (
          <p className="text-sm text-ink-subtle" aria-live="polite">
            Loading profile…
          </p>
        ) : (
          <ProfileDetails profile={profile} />
        )}
        <div className="flex justify-end">
          <button
            type="button"
            autoFocus
            onClick={() => dialogRef.current?.close()}
            className="focus-ring rounded-full border border-line px-5 py-2 text-sm font-medium transition-colors hover:bg-muted"
          >
            Close
          </button>
        </div>
      </div>
    </dialog>
  );
}

function ProfileDetails({ profile }: { profile: BorrowerProfile }) {
  const returnedCount = profile.recentLoans.filter((loan) => loan.status === "returned").length;
  const inProgressCount = profile.recentLoans.filter((loan) => loan.status === "approved").length;
  const ratings = profile.recentLoans.flatMap((loan) =>
    loan.rating === null ? [] : [loan.rating],
  );
  const averageRating =
    ratings.length === 0 ? null : ratings.reduce((sum, rating) => sum + rating, 0) / ratings.length;

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center gap-3">
        <p className="text-sm text-ink-muted">
          Member since{" "}
          <time dateTime={new Date(profile.memberSince).toISOString()}>
            {formatTimestampDate(profile.memberSince)}
          </time>
        </p>
        {profile.isTrustedLender && <TrustedLenderBadge />}
      </div>
      {averageRating !== null && (
        <p className="text-sm font-medium text-ink">
          Average rating {formatAverageRating(averageRating)} / {RETURN_RATING_MAX}
        </p>
      )}

      <section className="space-y-3">
        <div className="flex items-baseline justify-between gap-3">
          <h3 className="text-sm font-semibold text-ink">Recent loans</h3>
          {profile.recentLoans.length > 0 && (
            <p className="text-xs text-ink-subtle">
              {returnedCount} returned · {inProgressCount} in progress
            </p>
          )}
        </div>
        {profile.recentLoans.length === 0 ? (
          <p className="text-sm text-ink-subtle">No loans yet.</p>
        ) : (
          <ul
            aria-label="Recent loans"
            className="divide-y divide-line rounded-xl border border-line"
          >
            {profile.recentLoans.map((loan, index) => (
              // The history carries no loan ids on purpose; the order is stable.
              <li key={index} className="flex items-start justify-between gap-3 px-4 py-3">
                <div className="min-w-0">
                  <p className="font-mono text-xs text-ink-subtle uppercase">
                    {loan.toolCategory === null
                      ? "Removed tool"
                      : TOOL_CATEGORY_LABELS[loan.toolCategory]}
                  </p>
                  <p className="text-sm text-ink-muted">
                    <time dateTime={loan.startDate}>{formatLocalIsoDate(loan.startDate)}</time>
                    {" – "}
                    <time dateTime={loan.endDate}>{formatLocalIsoDate(loan.endDate)}</time>
                  </p>
                  {loan.rating !== null && (
                    <div className="mt-1.5">
                      <RatingStars rating={loan.rating} />
                    </div>
                  )}
                  {loan.comment !== null && (
                    <p className="mt-1 text-sm break-words text-ink-muted italic">{loan.comment}</p>
                  )}
                </div>
                <LoanStatusBadge status={loan.status} />
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}

// One decimal at most: "4.5", but "4" rather than "4.0".
function formatAverageRating(average: number): string {
  return String(Math.round(average * 10) / 10);
}
