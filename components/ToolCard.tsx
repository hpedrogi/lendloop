import { TOOL_CATEGORY_LABELS, TOOL_CONDITION_LABELS } from "@/convex/lib/constants";
import type { CatalogTool } from "@/lib/tool-filters";
import { ToolCover } from "./ToolCover";
import { TrustedLenderBadge } from "./TrustedLenderBadge";

type ToolCardProps = {
  tool: CatalogTool;
  onRequest: (tool: CatalogTool) => void;
};

export function ToolCard({ tool, onRequest }: ToolCardProps) {
  return (
    <article className="group relative flex h-full flex-col overflow-hidden rounded-2xl border border-line bg-card shadow-sm transition-shadow hover:shadow-popover">
      <ToolCover toolName={tool.name} imageUrl={tool.imageUrl} />
      {tool.isOwnerTrusted && (
        <div className="absolute top-3 right-3 z-10">
          <TrustedLenderBadge variant="icon" />
        </div>
      )}
      <div className="flex flex-1 flex-col p-5">
        <div className="flex items-start justify-between gap-3">
          <p className="font-mono text-xs text-ink-subtle uppercase">
            {TOOL_CATEGORY_LABELS[tool.category]}
          </p>
          <AvailabilityBadge isAvailable={tool.isAvailable} />
        </div>
        <h2 className="mt-1 font-serif text-lg text-ink">{tool.name}</h2>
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
        <div className="mt-5 border-t border-line pt-4">
          <button
            type="button"
            onClick={() => onRequest(tool)}
            aria-label={`Request to borrow ${tool.name}`}
            className="focus-ring w-full rounded-full bg-primary px-4 py-2 text-xs font-semibold tracking-wide text-on-primary uppercase transition hover:bg-primary-hover active:scale-95"
          >
            Request to borrow
          </button>
        </div>
      </div>
    </article>
  );
}

function AvailabilityBadge({ isAvailable }: { isAvailable: boolean }) {
  return (
    <span
      className={`shrink-0 rounded-full border px-2.5 py-0.5 text-xs font-medium ${
        isAvailable
          ? "border-available-line bg-available-bg text-available-fg"
          : "border-in-use-line bg-in-use-bg text-in-use-fg"
      }`}
    >
      {isAvailable ? "Available" : "Booked"}
    </span>
  );
}
