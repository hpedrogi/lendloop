"use client";

import { useQuery } from "convex/react";
import type { FunctionReturnType } from "convex/server";
import Link from "next/link";
import { useUserSync } from "@/components/providers/UserSync";
import { api } from "@/convex/_generated/api";
import { TOOL_CATEGORY_LABELS } from "@/convex/lib/constants";
import { formatLocalIsoDate, formatTimestampDate } from "@/lib/local-date";
import { LoanStatusBadge } from "./LoanStatusBadge";
import { TrustedLenderBadge } from "./TrustedLenderBadge";

export type MyRequest = FunctionReturnType<typeof api.loans.listMyRequests>[number];

export function MyRequestsList() {
  const { status } = useUserSync();
  // Skipped until the profile exists: listMyRequests resolves the caller by it.
  const requests = useQuery(api.loans.listMyRequests, status === "synced" ? {} : "skip");

  if (requests === undefined) {
    return (
      <p className="text-sm text-ink-subtle" aria-live="polite">
        Loading your requests…
      </p>
    );
  }

  if (requests.length === 0) {
    return (
      <div className="rounded-2xl border border-dashed border-line-strong bg-card px-6 py-10 text-center text-sm text-ink-subtle">
        <p>You have not requested any tools yet.</p>
        <Link
          href="/tools"
          className="focus-ring mt-3 inline-block rounded font-semibold text-primary underline"
        >
          Browse tools
        </Link>
      </div>
    );
  }

  return (
    <ul className="space-y-3" aria-label="My requests">
      {requests.map((request) => (
        <li key={request._id}>
          <RequestRow request={request} />
        </li>
      ))}
    </ul>
  );
}

function RequestRow({ request }: { request: MyRequest }) {
  return (
    <article className="flex flex-wrap items-start justify-between gap-4 rounded-2xl border border-line bg-card p-5 shadow-sm">
      <div>
        {request.toolCategory !== null && (
          <p className="font-mono text-xs text-ink-subtle uppercase">
            {TOOL_CATEGORY_LABELS[request.toolCategory]}
          </p>
        )}
        <h2 className="mt-1 font-serif text-lg text-ink">{request.toolName ?? "Removed tool"}</h2>
        {request.isLenderTrusted && (
          <div className="mt-2">
            <TrustedLenderBadge />
          </div>
        )}
        <p className="mt-1 text-sm text-ink-muted">
          <time dateTime={request.startDate}>{formatLocalIsoDate(request.startDate)}</time>
          {" – "}
          <time dateTime={request.endDate}>{formatLocalIsoDate(request.endDate)}</time>
        </p>
      </div>
      <div className="flex flex-col items-end gap-2">
        <p className="text-xs text-ink-subtle">
          Requested{" "}
          <time dateTime={new Date(request.requestedAt).toISOString()}>
            {formatTimestampDate(request.requestedAt)}
          </time>
        </p>
        <LoanStatusBadge status={request.status} />
      </div>
    </article>
  );
}
