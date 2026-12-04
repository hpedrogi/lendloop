"use client";

import { useMutation, useQuery } from "convex/react";
import type { FunctionReturnType } from "convex/server";
import { useState } from "react";
import { useUserSync } from "@/components/providers/UserSync";
import { api } from "@/convex/_generated/api";
import type { Id } from "@/convex/_generated/dataModel";
import {
  LOAN_STATUSES,
  LOAN_STATUS_LABELS,
  TOOL_CATEGORY_LABELS,
  type LoanStatus,
} from "@/convex/lib/constants";
import { getErrorCode, getErrorMessage } from "@/lib/errors";
import { formatLocalIsoDate, formatTimestampDate } from "@/lib/local-date";
import { BorrowerProfileDialog } from "./BorrowerProfileDialog";
import { FilterPill } from "./FilterPill";
import { LatestNotification } from "./LatestNotification";
import { LoanStatusBadge } from "./LoanStatusBadge";
import { ReturnLoanDialog } from "./ReturnLoanDialog";
import { ToolCover } from "./ToolCover";
import { TrustedLenderBadge } from "./TrustedLenderBadge";

export type IncomingRequest = FunctionReturnType<typeof api.loans.listIncomingRequests>[number];

type LoanAction = "approve" | "decline" | "markReturned";
// Returning a tool goes through ReturnLoanDialog, which collects the rating first.
type DirectLoanAction = Exclude<LoanAction, "markReturned">;

const ACTION_DONE_MESSAGES: Record<LoanAction, (toolName: string) => string> = {
  approve: (toolName) => `Request for ${toolName} approved.`,
  decline: (toolName) => `Request for ${toolName} declined.`,
  markReturned: (toolName) => `${toolName} marked as returned.`,
};

type Feedback = { kind: "success" | "error"; message: string };

// Only "requested" needs the lender's answer; everything else is history.
const PENDING_STATUS = "requested" satisfies LoanStatus;
type HistoryStatus = Exclude<LoanStatus, typeof PENDING_STATUS>;
const HISTORY_STATUSES = LOAN_STATUSES.filter(
  (status): status is HistoryStatus => status !== PENDING_STATUS,
);

export function IncomingRequests() {
  const { status } = useUserSync();
  // Skipped until the profile exists: listIncomingRequests resolves the caller by it.
  const requests = useQuery(api.loans.listIncomingRequests, status === "synced" ? {} : "skip");
  const approveLoan = useMutation(api.loans.approveLoan);
  const declineLoan = useMutation(api.loans.declineLoan);
  const [busyLoanId, setBusyLoanId] = useState<Id<"loans"> | null>(null);
  const [feedback, setFeedback] = useState<Feedback | null>(null);
  const [profileRequest, setProfileRequest] = useState<IncomingRequest | null>(null);
  const [returnRequest, setReturnRequest] = useState<IncomingRequest | null>(null);

  const mutations: Record<DirectLoanAction, (args: { loanId: Id<"loans"> }) => Promise<null>> = {
    approve: approveLoan,
    decline: declineLoan,
  };

  async function runAction(request: IncomingRequest, action: LoanAction) {
    if (busyLoanId !== null) {
      return;
    }
    setFeedback(null);
    if (action === "markReturned") {
      setReturnRequest(request);
      return;
    }
    setBusyLoanId(request._id);
    try {
      await mutations[action]({ loanId: request._id });
      setFeedback({
        kind: "success",
        message: ACTION_DONE_MESSAGES[action](request.toolName ?? "the removed tool"),
      });
    } catch (error: unknown) {
      const code = getErrorCode(error);
      const log = JSON.stringify({ event: "loan_action_failed", action, code });
      // Known codes (e.g. a date conflict) are expected and shown to the user.
      if (code === null) {
        console.error(log);
      } else {
        console.warn(log);
      }
      setFeedback({ kind: "error", message: getErrorMessage(error) });
    } finally {
      setBusyLoanId(null);
    }
  }

  return (
    <div className="space-y-6">
      <div aria-live="polite">
        {feedback?.kind === "success" && (
          <p
            role="status"
            className="rounded-lg border border-available-line bg-available-bg px-4 py-3 text-sm text-available-fg"
          >
            {feedback.message}
          </p>
        )}
        {feedback?.kind === "error" && (
          <p
            role="alert"
            className="rounded-lg bg-error-container px-4 py-3 text-sm text-on-error-container"
          >
            {feedback.message}
          </p>
        )}
      </div>
      <RequestResults
        requests={requests}
        busyLoanId={busyLoanId}
        onAction={runAction}
        onShowBorrower={setProfileRequest}
      />
      {profileRequest?.borrowerName != null && (
        <BorrowerProfileDialog
          key={profileRequest._id}
          loanId={profileRequest._id}
          borrowerName={profileRequest.borrowerName}
          onClose={() => setProfileRequest(null)}
        />
      )}
      {returnRequest !== null && (
        <ReturnLoanDialog
          key={returnRequest._id}
          loanId={returnRequest._id}
          toolName={returnRequest.toolName ?? "the removed tool"}
          borrowerName={returnRequest.borrowerName ?? "a former member"}
          onClose={() => setReturnRequest(null)}
          onReturned={(toolName) => {
            setReturnRequest(null);
            setFeedback({ kind: "success", message: ACTION_DONE_MESSAGES.markReturned(toolName) });
          }}
        />
      )}
    </div>
  );
}

function RequestResults({
  requests,
  busyLoanId,
  onAction,
  onShowBorrower,
}: {
  requests: IncomingRequest[] | undefined;
  busyLoanId: Id<"loans"> | null;
  onAction: (request: IncomingRequest, action: LoanAction) => void;
  onShowBorrower: (request: IncomingRequest) => void;
}) {
  if (requests === undefined) {
    return (
      <p className="text-sm text-ink-subtle" aria-live="polite">
        Loading incoming requests…
      </p>
    );
  }

  if (requests.length === 0) {
    return (
      <p className="rounded-2xl border border-dashed border-line-strong bg-card px-6 py-10 text-center text-sm text-ink-subtle">
        No one has asked to borrow your tools yet.
      </p>
    );
  }

  const pending = requests.filter((request) => request.status === PENDING_STATUS);
  const history = requests.filter((request) => request.status !== PENDING_STATUS);
  const rowProps = { busyLoanId, onAction, onShowBorrower };

  return (
    <div className="space-y-10">
      <section aria-labelledby="incoming-pending-heading" className="space-y-4">
        <h2 id="incoming-pending-heading" className="font-serif text-xl text-ink">
          Awaiting your answer ({pending.length})
        </h2>
        {pending.length === 0 ? (
          <EmptyNote>No requests are waiting for your answer.</EmptyNote>
        ) : (
          <RequestList
            label="Requests awaiting your answer"
            requests={pending}
            layout="stack"
            {...rowProps}
          />
        )}
      </section>
      <RequestHistory requests={history} {...rowProps} />
    </div>
  );
}

function RequestHistory({
  requests,
  ...rowProps
}: {
  requests: IncomingRequest[];
  busyLoanId: Id<"loans"> | null;
  onAction: (request: IncomingRequest, action: LoanAction) => void;
  onShowBorrower: (request: IncomingRequest) => void;
}) {
  // Every status starts visible so nothing is hidden until the lender chooses to.
  const [visibleStatuses, setVisibleStatuses] = useState<ReadonlySet<HistoryStatus>>(
    () => new Set(HISTORY_STATUSES),
  );

  function toggleStatus(status: HistoryStatus) {
    setVisibleStatuses((current) => {
      const next = new Set(current);
      if (next.has(status)) {
        next.delete(status);
      } else {
        next.add(status);
      }
      return next;
    });
  }

  const countByStatus = new Map<LoanStatus, number>();
  for (const request of requests) {
    countByStatus.set(request.status, (countByStatus.get(request.status) ?? 0) + 1);
  }
  const visibleRequests = requests.filter(
    (request) => request.status !== PENDING_STATUS && visibleStatuses.has(request.status),
  );

  return (
    <section aria-labelledby="incoming-history-heading" className="space-y-4">
      <h2 id="incoming-history-heading" className="font-serif text-xl text-ink">
        History
      </h2>
      <div role="group" aria-label="Show requests by status" className="flex flex-wrap gap-2">
        {HISTORY_STATUSES.map((status) => (
          <FilterPill
            key={status}
            isPressed={visibleStatuses.has(status)}
            onClick={() => toggleStatus(status)}
          >
            {LOAN_STATUS_LABELS[status]} ({countByStatus.get(status) ?? 0})
          </FilterPill>
        ))}
      </div>
      {visibleStatuses.size === 0 ? (
        <EmptyNote>Select a status to see its requests.</EmptyNote>
      ) : visibleRequests.length === 0 ? (
        <EmptyNote>No requests with the selected statuses.</EmptyNote>
      ) : (
        <RequestList
          label="Request history"
          requests={visibleRequests}
          layout="grid"
          {...rowProps}
        />
      )}
    </section>
  );
}

// History is browsed rather than acted on, so it packs two cards per row.
const LIST_LAYOUT_STYLES = {
  stack: "space-y-3",
  grid: "grid gap-3 md:grid-cols-2",
} as const;

// Full-width rows have room for a square photo as tall as the details beside it
// (category down to the latest notification); the two-column history grid keeps
// a small thumbnail.
const COVER_SIZES = {
  stack: { box: "w-40", height: "h-40", sizes: "200px" },
  grid: { box: "w-20 sm:w-24", height: "h-20 sm:h-24", sizes: "96px" },
} as const satisfies Record<keyof typeof LIST_LAYOUT_STYLES, object>;

function RequestList({
  label,
  requests,
  layout,
  busyLoanId,
  onAction,
  onShowBorrower,
}: {
  label: string;
  requests: IncomingRequest[];
  layout: keyof typeof LIST_LAYOUT_STYLES;
  busyLoanId: Id<"loans"> | null;
  onAction: (request: IncomingRequest, action: LoanAction) => void;
  onShowBorrower: (request: IncomingRequest) => void;
}) {
  return (
    <ul className={LIST_LAYOUT_STYLES[layout]} aria-label={label}>
      {requests.map((request) => (
        <li key={request._id}>
          <RequestRow
            request={request}
            layout={layout}
            isBusy={busyLoanId === request._id}
            onAction={(action) => onAction(request, action)}
            onShowBorrower={() => onShowBorrower(request)}
          />
        </li>
      ))}
    </ul>
  );
}

function EmptyNote({ children }: { children: string }) {
  return (
    <p className="rounded-2xl border border-dashed border-line-strong bg-card px-6 py-6 text-center text-sm text-ink-subtle">
      {children}
    </p>
  );
}

function RequestRow({
  request,
  layout,
  isBusy,
  onAction,
  onShowBorrower,
}: {
  request: IncomingRequest;
  layout: keyof typeof LIST_LAYOUT_STYLES;
  isBusy: boolean;
  onAction: (action: LoanAction) => void;
  onShowBorrower: () => void;
}) {
  const toolName = request.toolName ?? "Removed tool";

  const hasActions = request.status === "requested" || request.status === "approved";

  const details = (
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
      <p className="mt-2 text-sm text-ink-muted">
        Requested by{" "}
        {request.borrowerName === null ? (
          "a former member"
        ) : (
          <button
            type="button"
            onClick={onShowBorrower}
            aria-haspopup="dialog"
            className="focus-ring rounded font-semibold text-primary underline underline-offset-2 hover:text-primary-hover"
          >
            {request.borrowerName}
          </button>
        )}
        {request.isBorrowerTrusted && (
          <span className="ml-2 inline-block align-middle">
            <TrustedLenderBadge />
          </span>
        )}
      </p>
      <p className="mt-1 text-sm text-ink-muted">
        <time dateTime={request.startDate}>{formatLocalIsoDate(request.startDate)}</time>
        {" – "}
        <time dateTime={request.endDate}>{formatLocalIsoDate(request.endDate)}</time>
      </p>
      <LatestNotification activity={request.activity} />
    </div>
  );

  // Pinned to the bottom so cards in one grid row line up.
  const footer = (
    <div className="mt-auto flex flex-wrap items-center justify-between gap-3 border-t border-line pt-4">
      <p className="text-xs text-ink-subtle">
        Received{" "}
        <time dateTime={new Date(request.requestedAt).toISOString()}>
          {formatTimestampDate(request.requestedAt)}
        </time>
      </p>
      {hasActions && (
        <div className="flex flex-wrap items-center gap-2">
          {request.status === "requested" && (
            <>
              <ActionButton
                label={`Decline ${toolName}`}
                isBusy={isBusy}
                variant="secondary"
                onClick={() => onAction("decline")}
              >
                Decline
              </ActionButton>
              <ActionButton
                label={`Approve ${toolName}`}
                isBusy={isBusy}
                variant="primary"
                onClick={() => onAction("approve")}
              >
                Approve
              </ActionButton>
            </>
          )}
          {request.status === "approved" && (
            <ActionButton
              label={`Mark ${toolName} as returned`}
              isBusy={isBusy}
              variant="primary"
              onClick={() => onAction("markReturned")}
            >
              Mark as returned
            </ActionButton>
          )}
        </div>
      )}
    </div>
  );

  return (
    <article
      aria-busy={isBusy || undefined}
      className="flex h-full flex-col gap-4 rounded-2xl border border-line bg-card p-5 shadow-sm"
    >
      <div className="flex items-start gap-4">
        <div className={`shrink-0 overflow-hidden rounded-xl ${COVER_SIZES[layout].box}`}>
          <ToolCover
            toolName={toolName}
            imageUrl={request.toolImageUrl}
            heightClass={COVER_SIZES[layout].height}
            sizes={COVER_SIZES[layout].sizes}
          />
        </div>
        {details}
      </div>
      {footer}
    </article>
  );
}

function ActionButton({
  label,
  isBusy,
  variant,
  onClick,
  children,
}: {
  label: string;
  isBusy: boolean;
  variant: "primary" | "secondary";
  onClick: () => void;
  children: string;
}) {
  return (
    // aria-disabled instead of disabled: a disabled button drops focus.
    <button
      type="button"
      aria-label={label}
      aria-disabled={isBusy || undefined}
      onClick={onClick}
      className={`focus-ring rounded-full px-4 py-2 text-xs font-semibold transition aria-disabled:cursor-wait aria-disabled:opacity-70 ${
        variant === "primary"
          ? "bg-primary text-on-primary hover:bg-primary-hover"
          : "border border-line hover:bg-muted"
      }`}
    >
      {children}
    </button>
  );
}
