"use client";

import { useQuery } from "convex/react";
import { useId, useState } from "react";
import { api } from "@/convex/_generated/api";
import {
  TOOL_CATEGORIES,
  TOOL_CATEGORY_LABELS,
  TOOL_CONDITION_LABELS,
  type ToolCategory,
} from "@/convex/lib/constants";
import {
  EMPTY_LISTING_FILTERS,
  filterListings,
  hasActiveFilters,
  type AdminListing,
  type ListingFilters,
} from "@/lib/admin-filters";
import { FIELD_CLASS, LABEL_CLASS } from "@/lib/form-styles";
import { AdminFilterBar, NoFilterMatches } from "./AdminFilterBar";
import { AdminListingDialog } from "./AdminListingDialog";
import { FeedbackBanner, type Feedback } from "./FeedbackBanner";
import { RemoveToolDialog } from "./RemoveToolDialog";
import { ToolCover } from "./ToolCover";
import { TrustedLenderBadge } from "./TrustedLenderBadge";

function isToolCategory(value: string): value is ToolCategory {
  return (TOOL_CATEGORIES as readonly string[]).includes(value);
}

export function AdminListings() {
  const listings = useQuery(api.admin.listAllTools, {});
  const [toolToRemove, setToolToRemove] = useState<AdminListing | null>(null);
  const [toolToView, setToolToView] = useState<AdminListing | null>(null);
  const [feedback, setFeedback] = useState<Feedback | null>(null);
  const [filters, setFilters] = useState<ListingFilters>(EMPTY_LISTING_FILTERS);

  if (listings === undefined) {
    return (
      <p className="text-sm text-ink-subtle" aria-live="polite">
        Loading listings…
      </p>
    );
  }

  if (listings.length === 0) {
    return (
      <div className="space-y-4">
        <FeedbackBanner feedback={feedback} />
        <p className="rounded-2xl border border-dashed border-line-strong bg-card px-6 py-10 text-center text-sm text-ink-subtle">
          There are no active listings.
        </p>
      </div>
    );
  }

  const visibleListings = filterListings(listings, filters);

  return (
    <div className="space-y-4">
      <ListingFilterBar
        filters={filters}
        onChange={setFilters}
        shownCount={visibleListings.length}
        totalCount={listings.length}
      />
      <FeedbackBanner feedback={feedback} />
      {visibleListings.length === 0 ? (
        <NoFilterMatches noun="listings" />
      ) : (
        <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3" aria-label="All listings">
          {visibleListings.map((listing) => (
            <li key={listing._id} className="flex">
              <ListingCard
                listing={listing}
                onView={() => setToolToView(listing)}
                onRemove={() => {
                  setFeedback(null);
                  setToolToRemove(listing);
                }}
              />
            </li>
          ))}
        </ul>
      )}
      {toolToView !== null && (
        <AdminListingDialog
          key={toolToView._id}
          listing={toolToView}
          onClose={() => setToolToView(null)}
        />
      )}
      {toolToRemove !== null && (
        <RemoveToolDialog
          key={toolToRemove._id}
          tool={toolToRemove}
          asAdmin
          onClose={() => setToolToRemove(null)}
          onRemoved={(name) => {
            setToolToRemove(null);
            setFeedback({ kind: "success", message: `${name} was removed.` });
          }}
        />
      )}
    </div>
  );
}

function ListingFilterBar({
  filters,
  onChange,
  shownCount,
  totalCount,
}: {
  filters: ListingFilters;
  onChange: (filters: ListingFilters) => void;
  shownCount: number;
  totalCount: number;
}) {
  const id = useId();

  return (
    <AdminFilterBar
      label="Filter listings"
      shownCount={shownCount}
      totalCount={totalCount}
      noun="listings"
      canClear={hasActiveFilters(filters)}
      onClear={() => onChange(EMPTY_LISTING_FILTERS)}
    >
      <div className="sm:col-span-2">
        <label htmlFor={`${id}-query`} className={LABEL_CLASS}>
          Search by tool or owner
        </label>
        <input
          id={`${id}-query`}
          type="search"
          value={filters.query}
          onChange={(event) => onChange({ ...filters, query: event.target.value })}
          placeholder="e.g. drill or Maria"
          className={FIELD_CLASS}
        />
      </div>
      <div>
        <label htmlFor={`${id}-category`} className={LABEL_CLASS}>
          Category
        </label>
        <select
          id={`${id}-category`}
          value={filters.category}
          onChange={(event) => {
            const { value } = event.target;
            onChange({ ...filters, category: isToolCategory(value) ? value : "" });
          }}
          className={FIELD_CLASS}
        >
          <option value="">All categories</option>
          {TOOL_CATEGORIES.map((category) => (
            <option key={category} value={category}>
              {TOOL_CATEGORY_LABELS[category]}
            </option>
          ))}
        </select>
      </div>
    </AdminFilterBar>
  );
}

// The remove button stays visible instead of appearing on hover: hover-only
// controls are unreachable on touch screens and easy to miss with a keyboard.
// The whole card opens the read-only view through the title button, whose
// ::after covers the card; the remove button sits above it, since buttons
// cannot be nested.
function ListingCard({
  listing,
  onView,
  onRemove,
}: {
  listing: AdminListing;
  onView: () => void;
  onRemove: () => void;
}) {
  return (
    <article className="relative flex w-full flex-col overflow-hidden rounded-2xl border border-line bg-card shadow-sm transition-colors focus-within:border-line-strong hover:border-line-strong">
      <ToolCover toolName={listing.name} imageUrl={listing.imageUrls[0] ?? null} />
      <div className="flex-1 p-5">
        <p className="font-mono text-xs text-ink-subtle uppercase">
          {TOOL_CATEGORY_LABELS[listing.category]} · {TOOL_CONDITION_LABELS[listing.condition]}
        </p>
        <h3 className="mt-1 font-serif text-lg text-ink">
          <button
            type="button"
            onClick={onView}
            aria-haspopup="dialog"
            aria-label={`View ${listing.name}`}
            className="focus-ring cursor-pointer rounded text-left after:absolute after:inset-0 after:content-['']"
          >
            {listing.name}
          </button>
        </h3>
        <div className="mt-1 flex flex-wrap items-center gap-2 text-sm text-ink-muted">
          <span>Listed by {listing.ownerName ?? "a former member"}</span>
          {listing.isOwnerTrusted && <TrustedLenderBadge />}
        </div>
      </div>
      <div className="relative z-10 border-t border-line bg-card px-5 py-3">
        <button
          type="button"
          onClick={onRemove}
          aria-haspopup="dialog"
          aria-label={`Remove ${listing.name}`}
          className="focus-ring w-full rounded-full border border-line px-4 py-2 text-xs font-semibold text-error transition hover:bg-muted"
        >
          Remove
        </button>
      </div>
    </article>
  );
}
