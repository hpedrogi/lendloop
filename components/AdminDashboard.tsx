"use client";

import { useQuery } from "convex/react";
import type { FunctionReturnType } from "convex/server";
import { useState, type ReactNode } from "react";
import { api } from "@/convex/_generated/api";
import {
  ADMIN_DASHBOARD_LOANS_LIMIT,
  DASHBOARD_WINDOW_DAYS,
  RETURN_RATING_MAX,
  TOOL_CATEGORY_LABELS,
} from "@/convex/lib/constants";
import { formatLocalIsoDate } from "@/lib/local-date";
import { useToday } from "@/lib/use-today";
import { AutomationHealth } from "./AutomationHealth";
import { DailyRequestsChart } from "./DailyRequestsChart";
import { Panel, Stat } from "./DashboardCards";
import { DashboardDetailDialog, type DashboardDetail } from "./DashboardDetailDialog";
import { LoanStatusBadge } from "./LoanStatusBadge";

export type AdminDashboardData = FunctionReturnType<typeof api.admin.getDashboard>;

const NO_VALUE = "—";

function formatDecimal(value: number): string {
  return value.toLocaleString(undefined, { maximumFractionDigits: 1 });
}

function formatDays(value: number | null): string {
  if (value === null) return NO_VALUE;
  return `${formatDecimal(value)} ${value === 1 ? "day" : "days"}`;
}

function formatPercent(value: number | null): string {
  return value === null ? NO_VALUE : `${Math.round(value * 100)}%`;
}

function formatRating(value: number | null): string {
  return value === null ? NO_VALUE : `${formatDecimal(value)} / ${RETURN_RATING_MAX}`;
}

export type AdminSection = "members" | "listings" | "loans";

type AdminDashboardProps = {
  // Opens the admin tab behind a total.
  onOpenSection: (section: AdminSection) => void;
};

function formatTotal({ count, isCapped }: { count: number; isCapped: boolean }): string {
  return isCapped ? `${count}+` : String(count);
}

export function AdminDashboard({ onOpenSection }: AdminDashboardProps) {
  const today = useToday();
  const [openDetail, setOpenDetail] = useState<DashboardDetail | null>(null);
  // "Today" is only known after hydration, in the admin's own time zone.
  const dashboard = useQuery(
    api.admin.getDashboard,
    today === null ? "skip" : { today, timezoneOffsetMinutes: new Date().getTimezoneOffset() },
  );

  if (dashboard === undefined) {
    return (
      <p className="text-sm text-ink-subtle" aria-live="polite">
        Loading the overview…
      </p>
    );
  }

  const windowLabel = `Last ${DASHBOARD_WINDOW_DAYS} days, since ${formatLocalIsoDate(dashboard.windowStart)}`;

  return (
    <div className="space-y-6">
      {dashboard.isTruncated && (
        <p className="rounded-xl border border-in-use-line bg-in-use-bg px-4 py-3 text-sm text-in-use-fg">
          Only the latest {ADMIN_DASHBOARD_LOANS_LIMIT} loans are included, so these numbers
          undercount.
        </p>
      )}

      <Panel title="Totals">
        <div className="grid gap-3 sm:grid-cols-3">
          <Stat
            label="Members"
            value={formatTotal(dashboard.totals.members)}
            opensDialog={false}
            onSelect={() => onOpenSection("members")}
          />
          <Stat
            label="Listings"
            value={formatTotal(dashboard.totals.listings)}
            hint="Active listings"
            opensDialog={false}
            onSelect={() => onOpenSection("listings")}
          />
          <Stat
            label="Loans"
            value={formatTotal(dashboard.totals.loans)}
            hint="All time, any status"
            opensDialog={false}
            onSelect={() => onOpenSection("loans")}
          />
        </div>
      </Panel>

      <Panel title="Right now">
        <div className="grid gap-3 sm:grid-cols-3">
          <Stat
            label="Pending requests"
            value={String(dashboard.pendingCount)}
            onSelect={() => setOpenDetail({ kind: "pending" })}
          />
          <Stat
            label="Active loans"
            value={String(dashboard.activeCount)}
            onSelect={() => setOpenDetail({ kind: "active" })}
          />
          <Stat
            label="Overdue loans"
            value={String(dashboard.overdueCount)}
            hint={dashboard.overdueCount > 0 ? "Past their end date, not returned" : undefined}
            onSelect={() => setOpenDetail({ kind: "overdue" })}
          />
        </div>
      </Panel>

      <Panel title="Activity" subtitle={windowLabel}>
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <Stat label="Requests" value={String(dashboard.requestCount)} />
          <Stat
            label="Average loan"
            value={formatDays(dashboard.averageLoanDays)}
            hint="Approved and returned loans"
          />
          <Stat
            label="Approval rate"
            value={formatPercent(dashboard.approvalRate)}
            hint="Of requests lenders decided"
          />
          <Stat label="Return rating" value={formatRating(dashboard.averageReturnRating)} />
        </div>
        <div className="mt-6">
          <h3 className="text-sm font-medium text-ink">Requests per day</h3>
          <div className="mt-3">
            <DailyRequestsChart
              days={dashboard.requestsPerDay}
              onSelectDay={(date) => setOpenDetail({ kind: "requested_on", date })}
            />
          </div>
        </div>
      </Panel>

      {today !== null && <AutomationHealth today={today} windowLabel={windowLabel} />}

      <div className="grid gap-6 lg:grid-cols-2">
        <Panel title="Loans by category" subtitle={windowLabel}>
          {dashboard.loansByCategory.length === 0 ? (
            <p className="text-sm text-ink-subtle">No loans in this period.</p>
          ) : (
            <BreakdownList
              label="Loans by category"
              items={dashboard.loansByCategory.map(({ category, count }) => ({
                key: category,
                label: TOOL_CATEGORY_LABELS[category],
                count,
              }))}
            />
          )}
        </Panel>
        <Panel title="Loans by status" subtitle={windowLabel}>
          <BreakdownList
            label="Loans by status"
            items={dashboard.loansByStatus.map(({ status, count }) => ({
              key: status,
              label: <LoanStatusBadge status={status} />,
              count,
            }))}
          />
        </Panel>
      </div>

      {openDetail !== null && today !== null && (
        <DashboardDetailDialog
          detail={openDetail}
          today={today}
          onClose={() => setOpenDetail(null)}
        />
      )}
    </div>
  );
}

type BreakdownItem = { key: string; label: ReactNode; count: number };

// Horizontal bars in one hue: the labels carry identity, the length carries magnitude.
function BreakdownList({ label, items }: { label: string; items: BreakdownItem[] }) {
  const maxCount = Math.max(0, ...items.map((item) => item.count));
  return (
    <ul aria-label={label} className="space-y-3">
      {items.map((item) => (
        <li key={item.key} className="grid grid-cols-[8rem_1fr_2.5rem] items-center gap-3">
          {/* truncate clips overflow, which cut off the badges' borders, so it
              only wraps plain-text labels. */}
          <span className="flex min-w-0 items-center text-sm text-ink-muted">
            {typeof item.label === "string" ? (
              <span className="truncate">{item.label}</span>
            ) : (
              item.label
            )}
          </span>
          <span className="h-2 rounded-full bg-muted" aria-hidden="true">
            <span
              className="block h-full rounded-full bg-primary"
              style={{ width: maxCount === 0 ? 0 : `${(item.count / maxCount) * 100}%` }}
            />
          </span>
          <span className="text-right font-mono text-sm text-ink">{item.count}</span>
        </li>
      ))}
    </ul>
  );
}
