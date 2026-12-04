"use client";

import { useQuery } from "convex/react";
import { useState } from "react";
import { useUserSync } from "@/components/providers/UserSync";
import { api } from "@/convex/_generated/api";
import { useToday } from "@/lib/use-today";
import { LentItemCard, type LentItem } from "./LentItemCard";
import { ReturnLoanDialog } from "./ReturnLoanDialog";

// The lender's tools that are out right now, each with its notification
// lifecycle. Hidden when nothing is lent, so "My listings" stays about listings.
export function CurrentlyLent() {
  const { status } = useUserSync();
  const today = useToday();
  // Skipped until the profile exists and the local day is known (after hydration).
  const items = useQuery(
    api.loans.listMyLentItems,
    status === "synced" && today !== null ? { today } : "skip",
  );
  const [returning, setReturning] = useState<LentItem | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  if (today === null || items === undefined || (items.length === 0 && notice === null)) {
    return null;
  }

  // The query returns the newest loans first (so its limit keeps the latest);
  // the lender reads them oldest first.
  const orderedItems = [...items].reverse();

  return (
    <section aria-labelledby="currently-lent-heading" className="space-y-4">
      <h2 id="currently-lent-heading" className="font-serif text-xl text-ink">
        Currently lent
      </h2>
      <div aria-live="polite">
        {notice !== null && (
          <p
            role="status"
            className="rounded-lg border border-available-line bg-available-bg px-4 py-3 text-sm text-available-fg"
          >
            {notice}
          </p>
        )}
      </div>
      <ul className="space-y-4" aria-label="Currently lent">
        {orderedItems.map((item) => (
          <li key={item._id}>
            <LentItemCard
              item={item}
              today={today}
              onReturn={(selected) => {
                setNotice(null);
                setReturning(selected);
              }}
            />
          </li>
        ))}
      </ul>
      {returning !== null && (
        <ReturnLoanDialog
          key={returning._id}
          loanId={returning._id}
          toolName={returning.toolName ?? "the removed tool"}
          borrowerName={returning.borrowerName ?? "a former member"}
          onClose={() => setReturning(null)}
          onReturned={(toolName) => {
            setReturning(null);
            setNotice(`${toolName} is back. Thanks for lending it.`);
          }}
        />
      )}
    </section>
  );
}
