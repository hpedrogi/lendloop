"use client";

import { useQuery } from "convex/react";
import type { FunctionReturnType } from "convex/server";
import Link from "next/link";
import { useUserSync } from "@/components/providers/UserSync";
import { api } from "@/convex/_generated/api";
import { TOOL_CATEGORY_LABELS } from "@/convex/lib/constants";
import { formatLocalIsoDate, formatTimestampDate } from "@/lib/local-date";
import { useToday } from "@/lib/use-today";
import { BorrowedItemCard } from "./BorrowedItemCard";
import { LoanStatusBadge } from "./LoanStatusBadge";
import { ToolCover } from "./ToolCover";
import { TrustedLenderBadge } from "./TrustedLenderBadge";

export type MyRequest = FunctionReturnType<typeof api.loans.listMyRequests>[number];

export function MyRequestsList() {
  const { status } = useUserSync();
  // The countdowns need the viewer's local day, known only after hydration.
  const today = useToday();
  // Skipped until the profile exists: listMyRequests resolves the caller by it.
  const requests = useQuery(api.loans.listMyRequests, status === "synced" ? {} : "skip");

  if (requests === undefined || today === null) {
    return (
      <p className="text-sm text-ink-subtle" aria-live="polite">
        Loading your requests…
      </p>
    );
  }

  if (requests.length === 0) {
    return (
      <div className="rounded-2xl border border-dashed border-line-strong bg-card px-6 py-10 text-center text-sm text-ink-subtle">
        <p>You are not borrowing or waiting for any tool right now.</p>
        <Link
          href="/tools"
          className="focus-ring mt-3 inline-block rounded font-semibold text-primary underline"
        >
          Browse tools
        </Link>
      </div>
    );
  }

  // Most urgent first: overdue, then due soonest, then loans yet to start.
  const borrowing = requests
    .filter((request) => request.status === "approved")
    .sort((a, b) => a.endDate.localeCompare(b.endDate));
  const pending = requests.filter((request) => request.status === "requested");

  return (
    <div className="space-y-10">
      <section aria-labelledby="borrowing-heading" className="space-y-4">
        <h2 id="borrowing-heading" className="font-serif text-xl text-ink">
          Borrowing ({borrowing.length})
        </h2>
        {borrowing.length === 0 ? (
          <EmptyNote>You are not borrowing anything right now.</EmptyNote>
        ) : (
          <ul className="space-y-4" aria-label="Borrowing">
            {borrowing.map((item) => (
              <li key={item._id}>
                <BorrowedItemCard item={item} today={today} />
              </li>
            ))}
          </ul>
        )}
      </section>

      <section aria-labelledby="pending-heading" className="space-y-4">
        <h2 id="pending-heading" className="font-serif text-xl text-ink">
          Waiting for approval ({pending.length})
        </h2>
        {pending.length === 0 ? (
          <EmptyNote>No requests are waiting for an answer.</EmptyNote>
        ) : (
          <ul className="grid gap-3 md:grid-cols-2" aria-label="Waiting for approval">
            {pending.map((request) => (
              <li key={request._id}>
                <PendingRequestCard request={request} />
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}

function EmptyNote({ children }: { children: string }) {
  return (
    <p className="rounded-2xl border border-dashed border-line-strong bg-card px-6 py-6 text-center text-sm text-ink-subtle">
      {children}
    </p>
  );
}

function PendingRequestCard({ request }: { request: MyRequest }) {
  const toolName = request.toolName ?? "Removed tool";

  // The footer is pinned to the bottom so cards in one grid row line up.
  return (
    <article className="flex h-full flex-col gap-4 rounded-2xl border border-line bg-card p-5 shadow-sm">
      <div className="flex items-start gap-4">
        <div className="w-20 shrink-0 overflow-hidden rounded-xl">
          <ToolCover
            toolName={toolName}
            imageUrl={request.toolImageUrl}
            heightClass="h-20"
            sizes="80px"
          />
        </div>
        <div className="min-w-0 flex-1">
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              {request.toolCategory !== null && (
                <p className="font-mono text-xs text-ink-subtle uppercase">
                  {TOOL_CATEGORY_LABELS[request.toolCategory]}
                </p>
              )}
              <h3 className="mt-1 font-serif text-lg break-words text-ink">{toolName}</h3>
            </div>
            <LoanStatusBadge status={request.status} />
          </div>
          {request.isLenderTrusted && (
            <div className="mt-2">
              <TrustedLenderBadge />
            </div>
          )}
          <p className="mt-2 text-sm text-ink-muted">
            <time dateTime={request.startDate}>{formatLocalIsoDate(request.startDate)}</time>
            {" – "}
            <time dateTime={request.endDate}>{formatLocalIsoDate(request.endDate)}</time>
          </p>
        </div>
      </div>
      <p className="mt-auto border-t border-line pt-4 text-xs text-ink-subtle">
        Requested{" "}
        <time dateTime={new Date(request.requestedAt).toISOString()}>
          {formatTimestampDate(request.requestedAt)}
        </time>
      </p>
    </article>
  );
}
