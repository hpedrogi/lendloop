"use client";

import { useMutation, useQuery } from "convex/react";
import { useId, useState } from "react";
import { api } from "@/convex/_generated/api";
import type { Id } from "@/convex/_generated/dataModel";
import { USER_ROLES, USER_ROLE_LABELS, type UserRole } from "@/convex/lib/constants";
import {
  EMPTY_MEMBER_FILTERS,
  filterMembers,
  hasActiveFilters,
  type AdminUser,
  type MemberFilters,
  type TrustFilter,
} from "@/lib/admin-filters";
import { getErrorCode, getErrorMessage } from "@/lib/errors";
import { FIELD_CLASS, LABEL_CLASS } from "@/lib/form-styles";
import { formatTimestampDate } from "@/lib/local-date";
import { AdminFilterBar, NoFilterMatches } from "./AdminFilterBar";
import { FeedbackBanner, type Feedback } from "./FeedbackBanner";
import { TrustedLenderBadge } from "./TrustedLenderBadge";

const TRUST_OPTIONS: { value: TrustFilter; label: string }[] = [
  { value: "", label: "Everyone" },
  { value: "trusted", label: "Trusted" },
  { value: "untrusted", label: "Not trusted" },
];

function isTrustFilter(value: string): value is TrustFilter {
  return TRUST_OPTIONS.some((option) => option.value === value);
}

function isUserRole(value: string): value is UserRole {
  return (USER_ROLES as readonly string[]).includes(value);
}

export function AdminUsers() {
  const users = useQuery(api.admin.listUsers, {});
  const setTrustedLender = useMutation(api.admin.setTrustedLender);
  const [busyUserId, setBusyUserId] = useState<Id<"users"> | null>(null);
  const [feedback, setFeedback] = useState<Feedback | null>(null);
  const [filters, setFilters] = useState<MemberFilters>(EMPTY_MEMBER_FILTERS);

  async function toggleTrust(user: AdminUser) {
    if (busyUserId !== null) {
      return;
    }
    const isTrusted = !user.isTrustedLender;
    setFeedback(null);
    setBusyUserId(user._id);
    try {
      await setTrustedLender({ userId: user._id, isTrusted });
      setFeedback({
        kind: "success",
        message: isTrusted
          ? `${user.name} is now a Trusted Lender.`
          : `${user.name} is no longer a Trusted Lender.`,
      });
    } catch (error: unknown) {
      const code = getErrorCode(error);
      const log = JSON.stringify({ event: "trusted_lender_update_failed", code });
      if (code === null) {
        console.error(log);
      } else {
        console.warn(log);
      }
      setFeedback({ kind: "error", message: getErrorMessage(error) });
    } finally {
      setBusyUserId(null);
    }
  }

  if (users === undefined) {
    return (
      <p className="text-sm text-ink-subtle" aria-live="polite">
        Loading members…
      </p>
    );
  }

  const visibleUsers = filterMembers(users, filters);

  return (
    <div className="space-y-4">
      <MemberFilterBar
        filters={filters}
        onChange={setFilters}
        shownCount={visibleUsers.length}
        totalCount={users.length}
      />
      <FeedbackBanner feedback={feedback} />
      {visibleUsers.length === 0 ? (
        <NoFilterMatches noun="members" />
      ) : (
        <ul className="space-y-3" aria-label="Members">
          {visibleUsers.map((user) => (
            <li key={user._id}>
              <UserRow
                user={user}
                isBusy={busyUserId === user._id}
                onToggleTrust={() => toggleTrust(user)}
              />
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function MemberFilterBar({
  filters,
  onChange,
  shownCount,
  totalCount,
}: {
  filters: MemberFilters;
  onChange: (filters: MemberFilters) => void;
  shownCount: number;
  totalCount: number;
}) {
  const id = useId();

  return (
    <AdminFilterBar
      label="Filter members"
      shownCount={shownCount}
      totalCount={totalCount}
      noun="members"
      canClear={hasActiveFilters(filters)}
      onClear={() => onChange(EMPTY_MEMBER_FILTERS)}
    >
      <div>
        <label htmlFor={`${id}-query`} className={LABEL_CLASS}>
          Search by name
        </label>
        <input
          id={`${id}-query`}
          type="search"
          value={filters.query}
          onChange={(event) => onChange({ ...filters, query: event.target.value })}
          placeholder="e.g. Maria"
          className={FIELD_CLASS}
        />
      </div>
      <div>
        <label htmlFor={`${id}-trust`} className={LABEL_CLASS}>
          Trust
        </label>
        <select
          id={`${id}-trust`}
          value={filters.trust}
          onChange={(event) => {
            const { value } = event.target;
            onChange({ ...filters, trust: isTrustFilter(value) ? value : "" });
          }}
          className={FIELD_CLASS}
        >
          {TRUST_OPTIONS.map((option) => (
            <option key={option.value} value={option.value}>
              {option.label}
            </option>
          ))}
        </select>
      </div>
      <div>
        <label htmlFor={`${id}-role`} className={LABEL_CLASS}>
          Role
        </label>
        <select
          id={`${id}-role`}
          value={filters.role}
          onChange={(event) => {
            const { value } = event.target;
            onChange({ ...filters, role: isUserRole(value) ? value : "" });
          }}
          className={FIELD_CLASS}
        >
          <option value="">All roles</option>
          {USER_ROLES.map((role) => (
            <option key={role} value={role}>
              {USER_ROLE_LABELS[role]}
            </option>
          ))}
        </select>
      </div>
    </AdminFilterBar>
  );
}

function UserRow({
  user,
  isBusy,
  onToggleTrust,
}: {
  user: AdminUser;
  isBusy: boolean;
  onToggleTrust: () => void;
}) {
  const listingsLabel = `${user.activeListings} active ${
    user.activeListings === 1 ? "listing" : "listings"
  }`;

  return (
    <article
      aria-busy={isBusy || undefined}
      className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-line bg-card p-5 shadow-sm"
    >
      <div>
        <div className="flex flex-wrap items-center gap-2">
          <h3 className="font-serif text-lg text-ink">{user.name}</h3>
          {user.role === "admin" && (
            <span className="rounded-full border border-line bg-muted px-2.5 py-0.5 text-xs font-medium text-ink-muted">
              {USER_ROLE_LABELS.admin}
            </span>
          )}
          {user.isTrustedLender && <TrustedLenderBadge />}
        </div>
        <p className="mt-1 text-sm text-ink-muted">
          {listingsLabel} · Member since{" "}
          <time dateTime={new Date(user.memberSince).toISOString()}>
            {formatTimestampDate(user.memberSince)}
          </time>
        </p>
      </div>
      {/* aria-disabled instead of disabled: a disabled button drops focus. */}
      <button
        type="button"
        onClick={onToggleTrust}
        aria-disabled={isBusy || undefined}
        aria-label={
          user.isTrustedLender
            ? `Remove Trusted Lender from ${user.name}`
            : `Mark ${user.name} as Trusted Lender`
        }
        className={`focus-ring rounded-full px-4 py-2 text-xs font-semibold transition aria-disabled:cursor-wait aria-disabled:opacity-70 ${
          user.isTrustedLender
            ? "border border-line hover:bg-muted"
            : "bg-primary text-on-primary hover:bg-primary-hover"
        }`}
      >
        {user.isTrustedLender ? "Remove trust" : "Mark as trusted"}
      </button>
    </article>
  );
}
