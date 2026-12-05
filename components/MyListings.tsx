"use client";

import { useQuery } from "convex/react";
import type { FunctionReturnType } from "convex/server";
import { useState, type ReactNode } from "react";
import { useUserSync } from "@/components/providers/UserSync";
import { api } from "@/convex/_generated/api";
import { TOOL_CATEGORY_LABELS, TOOL_CONDITION_LABELS } from "@/convex/lib/constants";
import { AddToolCard } from "./AddToolCard";
import { PlusIcon } from "./HomeIcons";
import { RemoveToolDialog } from "./RemoveToolDialog";
import { ToolCover } from "./ToolCover";
import { ToolFormDialog } from "./ToolFormDialog";
import { TrustedLenderBadge } from "./TrustedLenderBadge";

export type MyListing = FunctionReturnType<typeof api.tools.listMyListings>[number];

type OpenDialog =
  { kind: "create" } | { kind: "edit"; tool: MyListing } | { kind: "remove"; tool: MyListing };

type MyListingsProps = {
  // The page header, rendered in a row with the Add a tool button.
  header: ReactNode;
  // Content between the header and the grid (e.g. Currently lent).
  children?: ReactNode;
};

export function MyListings({ header, children }: MyListingsProps) {
  const { status } = useUserSync();
  const isSynced = status === "synced";
  // Skipped until the profile exists: listMyListings resolves the caller by it.
  const listings = useQuery(api.tools.listMyListings, isSynced ? {} : "skip");
  const [openDialog, setOpenDialog] = useState<OpenDialog | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  function openFresh(dialog: OpenDialog) {
    setNotice(null);
    setOpenDialog(dialog);
  }

  function finish(message: string) {
    setOpenDialog(null);
    setNotice(message);
  }

  return (
    <section className="space-y-8">
      {/* The grid also ends with an add card; this button keeps the action in
          reach without scrolling past every listing. */}
      <div className="flex flex-wrap items-end justify-between gap-4">
        {header}
        {/* Unavailable until the member is synced: before that the Convex
            client may not be authenticated yet, and the form's photo upload
            would fail as signed out. aria-disabled keeps the button focusable. */}
        <button
          type="button"
          aria-disabled={!isSynced || undefined}
          onClick={() => {
            if (isSynced) {
              openFresh({ kind: "create" });
            }
          }}
          className="focus-ring inline-flex shrink-0 items-center gap-1.5 rounded-full bg-primary px-5 py-2 text-xs font-semibold tracking-wide text-on-primary uppercase transition hover:bg-primary-hover active:scale-95 aria-disabled:cursor-wait aria-disabled:opacity-60 aria-disabled:active:scale-100"
        >
          <PlusIcon />
          Add a tool
        </button>
      </div>

      {children}

      <div className="space-y-6">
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

        <ListingResults
          listings={listings}
          onAdd={() => openFresh({ kind: "create" })}
          onEdit={(tool) => openFresh({ kind: "edit", tool })}
          onRemove={(tool) => openFresh({ kind: "remove", tool })}
        />

        {openDialog?.kind === "create" && (
          <ToolFormDialog
            onClose={() => setOpenDialog(null)}
            onSaved={(name) => finish(`${name} is now listed.`)}
          />
        )}
        {openDialog?.kind === "edit" && (
          <ToolFormDialog
            key={openDialog.tool._id}
            tool={openDialog.tool}
            onClose={() => setOpenDialog(null)}
            onSaved={(name) => finish(`${name} was updated.`)}
          />
        )}
        {openDialog?.kind === "remove" && (
          <RemoveToolDialog
            key={openDialog.tool._id}
            tool={openDialog.tool}
            onClose={() => setOpenDialog(null)}
            onRemoved={(name) => finish(`${name} was removed.`)}
          />
        )}
      </div>
    </section>
  );
}

function ListingResults({
  listings,
  onAdd,
  onEdit,
  onRemove,
}: {
  listings: MyListing[] | undefined;
  onAdd: () => void;
  onEdit: (tool: MyListing) => void;
  onRemove: (tool: MyListing) => void;
}) {
  if (listings === undefined) {
    return (
      <p className="text-sm text-ink-subtle" aria-live="polite">
        Loading your listings…
      </p>
    );
  }

  return (
    <div className="space-y-6">
      {listings.length === 0 && (
        <p className="text-sm text-ink-subtle">
          You are not lending any tools yet. Add one and your neighbors can ask to borrow it.
        </p>
      )}
      {/* The add card is the grid's last slot, so it is there even with no listings. */}
      <ul className="grid grid-cols-1 gap-6 sm:grid-cols-2 lg:grid-cols-3" aria-label="My listings">
        {listings.map((tool) => (
          <li key={tool._id}>
            <ListingCard tool={tool} onEdit={onEdit} onRemove={onRemove} />
          </li>
        ))}
        <li>
          <AddToolCard onAdd={onAdd} />
        </li>
      </ul>
    </div>
  );
}

function ListingCard({
  tool,
  onEdit,
  onRemove,
}: {
  tool: MyListing;
  onEdit: (tool: MyListing) => void;
  onRemove: (tool: MyListing) => void;
}) {
  return (
    <article className="group flex h-full flex-col overflow-hidden rounded-2xl border border-line bg-card shadow-sm">
      <ToolCover toolName={tool.name} imageUrl={tool.images[0]?.url ?? null} />
      <div className="flex flex-1 flex-col p-5">
        <p className="font-mono text-xs text-ink-subtle uppercase">
          {TOOL_CATEGORY_LABELS[tool.category]}
        </p>
        <h2 className="mt-1 font-serif text-lg text-ink">{tool.name}</h2>
        {tool.isOwnerTrusted && (
          <div className="mt-2">
            <TrustedLenderBadge />
          </div>
        )}
        <dl className="mt-3 flex-1 space-y-2 text-sm">
          <div className="flex gap-1.5">
            <dt className="text-ink-subtle">Condition:</dt>
            <dd className="font-medium text-ink-muted">{TOOL_CONDITION_LABELS[tool.condition]}</dd>
          </div>
          <div>
            <dt className="sr-only">Description</dt>
            <dd className="leading-relaxed text-ink-subtle">{tool.description}</dd>
          </div>
        </dl>
        <div className="mt-5 flex gap-3 border-t border-line pt-4">
          <button
            type="button"
            onClick={() => onEdit(tool)}
            aria-label={`Edit ${tool.name}`}
            className="focus-ring flex-1 rounded-full border border-line px-4 py-2 text-xs font-semibold transition-colors hover:bg-muted"
          >
            Edit
          </button>
          <button
            type="button"
            onClick={() => onRemove(tool)}
            aria-label={`Remove ${tool.name}`}
            className="focus-ring flex-1 rounded-full border border-error-container px-4 py-2 text-xs font-semibold text-error transition-colors hover:bg-error-container"
          >
            Remove
          </button>
        </div>
      </div>
    </article>
  );
}
