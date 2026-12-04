"use client";

import Image from "next/image";
import { useEffect, useId, useRef, useState } from "react";
import { TOOL_CATEGORY_LABELS, TOOL_CONDITION_LABELS } from "@/convex/lib/constants";
import type { AdminListing } from "@/lib/admin-filters";
import { FIELD_CLASS, LABEL_CLASS } from "@/lib/form-styles";
import { TrustedLenderBadge } from "./TrustedLenderBadge";

// Read-only fields keep the edit form's look, minus the editable affordances.
const READ_ONLY_FIELD_CLASS = `${FIELD_CLASS} cursor-default bg-muted`;

type AdminListingDialogProps = {
  listing: AdminListing;
  onClose: () => void;
};

// The edit form's layout, read-only: an admin moderates listings but never
// edits someone else's (admins can only remove, see admin.removeAnyTool).
export function AdminListingDialog({ listing, onClose }: AdminListingDialogProps) {
  const id = useId();
  const dialogRef = useRef<HTMLDialogElement>(null);
  const titleId = `${id}-title`;

  useEffect(() => {
    dialogRef.current?.showModal();
  }, []);

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby={titleId}
      onClose={onClose}
      className="m-auto max-h-[90vh] w-full max-w-lg overflow-y-auto rounded-2xl border border-line bg-card p-0 text-ink shadow-popover backdrop:bg-hero/60"
    >
      <div className="space-y-5 p-6">
        <div className="flex items-start justify-between gap-4">
          <div className="min-w-0">
            <p className="font-mono text-xs text-primary uppercase">Listing</p>
            <h2 id={titleId} className="mt-1 font-serif text-2xl break-words">
              {listing.name}
            </h2>
          </div>
          <div className="flex shrink-0 flex-col items-end gap-1 text-right">
            <p className="text-xs text-ink-subtle">Listed by</p>
            <p className="text-sm font-semibold text-ink">
              {listing.ownerName ?? "a former member"}
            </p>
            {listing.isOwnerTrusted && <TrustedLenderBadge />}
          </div>
        </div>

        <ReadOnlyField id={`${id}-name`} label="Name" value={listing.name} />
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <ReadOnlyField
            id={`${id}-category`}
            label="Category"
            value={TOOL_CATEGORY_LABELS[listing.category]}
          />
          <ReadOnlyField
            id={`${id}-condition`}
            label="Condition"
            value={TOOL_CONDITION_LABELS[listing.condition]}
          />
        </div>
        <div>
          <label htmlFor={`${id}-description`} className={LABEL_CLASS}>
            Description
          </label>
          <textarea
            id={`${id}-description`}
            readOnly
            value={listing.description}
            rows={3}
            className={`${READ_ONLY_FIELD_CLASS} h-auto py-2`}
          />
        </div>

        <PhotoGrid toolName={listing.name} imageUrls={listing.imageUrls} />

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

function ReadOnlyField({ id, label, value }: { id: string; label: string; value: string }) {
  return (
    <div>
      <label htmlFor={id} className={LABEL_CLASS}>
        {label}
      </label>
      <input id={id} type="text" readOnly value={value} className={READ_ONLY_FIELD_CLASS} />
    </div>
  );
}

// The selected photo is shown whole (object-contain) so nothing is cropped
// out of what the admin is moderating; the thumbnails below pick which one.
function PhotoGrid({ toolName, imageUrls }: { toolName: string; imageUrls: string[] }) {
  const [selectedIndex, setSelectedIndex] = useState(0);
  const selectedUrl = imageUrls[selectedIndex];

  return (
    <div>
      <div className="flex items-baseline justify-between gap-3">
        <p className={LABEL_CLASS}>Photos</p>
        <span className="text-xs text-ink-subtle">{imageUrls.length}</span>
      </div>
      {selectedUrl === undefined ? (
        <p className="rounded-2xl border border-dashed border-line-strong px-4 py-6 text-center text-sm text-ink-subtle">
          This listing has no photos.
        </p>
      ) : (
        <div className="space-y-3">
          <div className="relative aspect-[4/3] overflow-hidden rounded-2xl bg-muted">
            <Image
              src={selectedUrl}
              alt={describePhoto(toolName, selectedIndex)}
              fill
              sizes="(min-width: 640px) 464px, 100vw"
              className="object-contain"
            />
            {selectedIndex === 0 && (
              <span className="absolute bottom-2 left-2 rounded-full bg-hero/75 px-2.5 py-0.5 text-xs font-semibold text-white">
                Cover
              </span>
            )}
          </div>
          {imageUrls.length > 1 && (
            <ul aria-label="Photos" className="grid grid-cols-5 gap-2">
              {imageUrls.map((url, index) => (
                <li key={url}>
                  <button
                    type="button"
                    onClick={() => setSelectedIndex(index)}
                    aria-label={`Show ${describePhoto(toolName, index)}`}
                    aria-pressed={index === selectedIndex}
                    className="focus-ring relative block aspect-square w-full overflow-hidden rounded-xl bg-muted ring-primary aria-pressed:ring-2"
                  >
                    <Image src={url} alt="" fill sizes="88px" className="object-cover" />
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </div>
  );
}

function describePhoto(toolName: string, index: number): string {
  return index === 0 ? `photo 1 of ${toolName} (cover)` : `photo ${index + 1} of ${toolName}`;
}
