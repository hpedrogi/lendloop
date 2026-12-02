"use client";

import { useMutation, useQuery } from "convex/react";
import type { FunctionReturnType } from "convex/server";
import { useState } from "react";
import { useUserSync } from "@/components/providers/UserSync";
import { api } from "@/convex/_generated/api";
import type { Id } from "@/convex/_generated/dataModel";
import { TOOL_CATEGORY_LABELS } from "@/convex/lib/constants";
import { getErrorCode, getErrorMessage } from "@/lib/errors";
import { formatLocalIsoDate, formatTimestampDate } from "@/lib/local-date";
import { BorrowerProfileDialog } from "./BorrowerProfileDialog";
import { LoanStatusBadge } from "./LoanStatusBadge";
import { ReturnLoanDialog } from "./ReturnLoanDialog";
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

  return (
    <ul className="space-y-3" aria-label="Incoming requests">
      {requests.map((request) => (
        <li key={request._id}>
          <RequestRow
            request={request}
            isBusy={busyLoanId === request._id}
            onAction={(action) => onAction(request, action)}
            onShowBorrower={() => onShowBorrower(request)}
          />
        </li>
      ))}
    </ul>
  );
}

function RequestRow({
  request,
  isBusy,
  onAction,
  onShowBorrower,
}: {
  request: IncomingRequest;
  isBusy: boolean;
  onAction: (action: LoanAction) => void;
  onShowBorrower: () => void;
}) {
  const toolName = request.toolName ?? "Removed tool";

  return (
    <article
      aria-busy={isBusy || undefined}
      className="flex flex-wrap items-start justify-between gap-4 rounded-2xl border border-line bg-card p-5 shadow-sm"
    >
      <div>
        {request.toolCategory !== null && (
          <p className="font-mono text-xs text-ink-subtle uppercase">
            {TOOL_CATEGORY_LABELS[request.toolCategory]}
          </p>
        )}
        <h2 className="mt-1 font-serif text-lg text-ink">{toolName}</h2>
        {request.isLenderTrusted && (
          <div className="mt-2">
            <TrustedLenderBadge />
          </div>
        )}
        <p className="mt-1 text-sm text-ink-muted">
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
          )}{" "}
          · <time dateTime={request.startDate}>{formatLocalIsoDate(request.startDate)}</time>
          {" – "}
          <time dateTime={request.endDate}>{formatLocalIsoDate(request.endDate)}</time>
        </p>
      </div>
      <div className="flex flex-col items-end gap-3">
        <p className="text-xs text-ink-subtle">
          Received{" "}
          <time dateTime={new Date(request.requestedAt).toISOString()}>
            {formatTimestampDate(request.requestedAt)}
          </time>
        </p>
        <div className="flex flex-wrap items-center justify-end gap-3">
          <LoanStatusBadge status={request.status} />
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
      </div>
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
