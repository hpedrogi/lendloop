import { TOOL_CATEGORY_LABELS, type ToolCategory } from "@/convex/lib/constants";
import { ToolCover } from "./ToolCover";

export type ToolSummary = {
  name: string;
  category: ToolCategory;
  imageUrl: string | null;
};

export function ToolSummaryList({ tools }: { tools: ToolSummary[] }) {
  if (tools.length === 0) {
    return (
      <p className="rounded-2xl border border-dashed border-line-strong bg-card px-6 py-10 text-center text-sm text-ink-subtle">
        No tools listed yet. Be the first to lend one!
      </p>
    );
  }

  return (
    <ul className="grid grid-cols-1 gap-6 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
      {tools.map((tool, index) => (
        <li
          // The public projection has no id by design, so position is the only stable key.
          key={`${tool.name}-${index}`}
          className="group flex flex-col overflow-hidden rounded-2xl border border-line bg-card shadow-sm transition-shadow hover:shadow-popover"
        >
          <ToolCover toolName={tool.name} imageUrl={tool.imageUrl} />
          <div className="flex flex-1 flex-col justify-between p-5">
            <div>
              <p className="mb-1 font-mono text-xs text-ink-subtle uppercase">
                {TOOL_CATEGORY_LABELS[tool.category]}
              </p>
              <p className="font-serif text-lg text-ink transition-colors group-hover:text-primary">
                {tool.name}
              </p>
            </div>
            <p className="mt-5 flex items-center gap-1.5 border-t border-line pt-3 text-xs text-ink-subtle">
              <LockGlyph />
              Sign in to request
            </p>
          </div>
        </li>
      ))}
    </ul>
  );
}

function LockGlyph() {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      className="size-3.5 text-ink-subtle"
    >
      <rect x="5" y="11" width="14" height="10" rx="2" />
      <path d="M8 11V7a4 4 0 0 1 8 0v4" />
    </svg>
  );
}
