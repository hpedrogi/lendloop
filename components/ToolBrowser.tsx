"use client";

import { useQuery } from "convex/react";
import Link from "next/link";
import { useState } from "react";
import { useUserSync } from "@/components/providers/UserSync";
import { api } from "@/convex/_generated/api";
import {
  EMPTY_TOOL_FILTERS,
  filterTools,
  getAvailabilityRange,
  hasDateRange,
  type CatalogTool,
  type ToolFilters as Filters,
} from "@/lib/tool-filters";
import { useToday } from "@/lib/use-today";
import { BorrowRequestDialog } from "./BorrowRequestDialog";
import { ToolCard } from "./ToolCard";
import { ToolFilters } from "./ToolFilters";

export function ToolBrowser() {
  const { status } = useUserSync();
  const today = useToday();
  const [filters, setFilters] = useState<Filters>(EMPTY_TOOL_FILTERS);
  const [selectedTool, setSelectedTool] = useState<CatalogTool | null>(null);
  const [requestedToolName, setRequestedToolName] = useState<string | null>(null);

  const range = today === null ? null : getAvailabilityRange(filters, today);
  // Skipped until the profile exists: listCatalog resolves the caller by it.
  const tools = useQuery(
    api.tools.listCatalog,
    status === "synced" && range !== null ? range : "skip",
  );

  function handleRequestSuccess(tool: CatalogTool) {
    setSelectedTool(null);
    setRequestedToolName(tool.name);
  }

  return (
    <div className="space-y-6">
      <ToolFilters
        filters={filters}
        onChange={setFilters}
        onReset={() => setFilters(EMPTY_TOOL_FILTERS)}
      />

      <div aria-live="polite">
        {requestedToolName !== null && (
          <p
            role="status"
            className="rounded-lg border border-available-line bg-available-bg px-4 py-3 text-sm text-available-fg"
          >
            Request sent for <strong>{requestedToolName}</strong>. Track it in{" "}
            <Link href="/requests" className="focus-ring rounded font-semibold underline">
              My requests
            </Link>
            .
          </p>
        )}
      </div>

      <ToolResults
        tools={tools}
        filters={filters}
        onRequest={(tool) => {
          setRequestedToolName(null);
          setSelectedTool(tool);
        }}
      />

      {selectedTool !== null && today !== null && (
        <BorrowRequestDialog
          key={selectedTool._id}
          tool={selectedTool}
          today={today}
          initialRange={
            hasDateRange(filters)
              ? { startDate: filters.from, endDate: filters.to }
              : { startDate: today, endDate: today }
          }
          onClose={() => setSelectedTool(null)}
          onSuccess={handleRequestSuccess}
        />
      )}
    </div>
  );
}

function ToolResults({
  tools,
  filters,
  onRequest,
}: {
  tools: CatalogTool[] | undefined;
  filters: Filters;
  onRequest: (tool: CatalogTool) => void;
}) {
  if (tools === undefined) {
    return (
      <p className="text-sm text-ink-subtle" aria-live="polite">
        Loading tools…
      </p>
    );
  }

  if (tools.length === 0) {
    return <EmptyState>No tools listed yet. Be the first to lend one!</EmptyState>;
  }

  const visibleTools = filterTools(tools, filters);
  if (visibleTools.length === 0) {
    return <EmptyState>No tools match these filters.</EmptyState>;
  }

  return (
    <section aria-label="Tools">
      <p className="mb-4 text-xs text-ink-subtle" aria-live="polite">
        Showing {visibleTools.length} of {tools.length} tools
        {hasDateRange(filters) ? " free for the selected dates" : ", availability for today"}.
      </p>
      <ul className="grid grid-cols-1 gap-6 sm:grid-cols-2 lg:grid-cols-3">
        {visibleTools.map((tool) => (
          <li key={tool._id}>
            <ToolCard tool={tool} onRequest={onRequest} />
          </li>
        ))}
      </ul>
    </section>
  );
}

function EmptyState({ children }: { children: string }) {
  return (
    <p className="rounded-2xl border border-dashed border-line-strong bg-card px-6 py-10 text-center text-sm text-ink-subtle">
      {children}
    </p>
  );
}
