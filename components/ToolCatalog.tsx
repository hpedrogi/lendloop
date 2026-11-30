"use client";

import { useState } from "react";
import { TOOL_CATEGORIES, TOOL_CATEGORY_LABELS, type ToolCategory } from "@/convex/lib/constants";
import { ToolSummaryList, type ToolSummary } from "./ToolSummaryList";

// Filtering happens on the client because the public list is already capped
// (PUBLIC_TOOLS_LIMIT) and carries only name + category.
export function ToolCatalog({ tools }: { tools: ToolSummary[] }) {
  const [selected, setSelected] = useState<ToolCategory | null>(null);

  if (tools.length === 0) {
    return <ToolSummaryList tools={tools} />;
  }

  const countByCategory = new Map<ToolCategory, number>();
  for (const tool of tools) {
    countByCategory.set(tool.category, (countByCategory.get(tool.category) ?? 0) + 1);
  }
  // Constant order keeps the pills from reshuffling as tools are added.
  const presentCategories = TOOL_CATEGORIES.filter((category) => countByCategory.has(category));
  const visibleTools =
    selected === null ? tools : tools.filter((tool) => tool.category === selected);

  return (
    <div className="space-y-8">
      <div role="group" aria-label="Filter by category" className="flex flex-wrap gap-2">
        <FilterPill isPressed={selected === null} onClick={() => setSelected(null)}>
          All tools ({tools.length})
        </FilterPill>
        {presentCategories.map((category) => (
          <FilterPill
            key={category}
            isPressed={selected === category}
            onClick={() => setSelected(category)}
          >
            {TOOL_CATEGORY_LABELS[category]} ({countByCategory.get(category)})
          </FilterPill>
        ))}
      </div>
      <ToolSummaryList tools={visibleTools} />
    </div>
  );
}

function FilterPill({
  isPressed,
  onClick,
  children,
}: {
  isPressed: boolean;
  onClick: () => void;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      aria-pressed={isPressed}
      onClick={onClick}
      className={`focus-ring rounded-full px-5 py-2 text-xs transition-colors ${
        isPressed
          ? "bg-primary font-semibold text-on-primary shadow-sm"
          : "border border-line bg-card font-medium text-ink hover:bg-muted"
      }`}
    >
      {children}
    </button>
  );
}
