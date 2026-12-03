import type { ReactNode } from "react";

type AdminFilterBarProps = {
  label: string;
  shownCount: number;
  totalCount: number;
  noun: string;
  canClear: boolean;
  onClear: () => void;
  children: ReactNode;
};

// Shared frame for the admin search forms; each tab supplies its own fields.
export function AdminFilterBar({
  label,
  shownCount,
  totalCount,
  noun,
  canClear,
  onClear,
  children,
}: AdminFilterBarProps) {
  return (
    <form
      role="search"
      aria-label={label}
      onSubmit={(event) => event.preventDefault()}
      className="space-y-3 rounded-2xl border border-line bg-card p-5 shadow-sm"
    >
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">{children}</div>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-xs text-ink-subtle" aria-live="polite">
          Showing {shownCount} of {totalCount} {noun}
        </p>
        {canClear && (
          <button
            type="button"
            onClick={onClear}
            className="focus-ring rounded-full border border-line px-4 py-1.5 text-xs font-medium transition-colors hover:bg-muted"
          >
            Clear filters
          </button>
        )}
      </div>
    </form>
  );
}

// Shown instead of the list when the data exists but the filters hide all of it.
export function NoFilterMatches({ noun }: { noun: string }) {
  return (
    <p className="rounded-2xl border border-dashed border-line-strong bg-card px-6 py-10 text-center text-sm text-ink-subtle">
      No {noun} match these filters.
    </p>
  );
}
