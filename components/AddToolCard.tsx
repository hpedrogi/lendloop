import { PlusIcon } from "./HomeIcons";

// Sized like a ToolCard so it sits in the catalog grid as the last "slot".
export function AddToolCard({ onAdd }: { onAdd: () => void }) {
  return (
    <button
      type="button"
      onClick={onAdd}
      aria-label="Add a tool"
      className="focus-ring group flex h-full min-h-56 w-full flex-col items-center justify-center gap-3 rounded-2xl border-2 border-dashed border-line-strong bg-card/60 p-5 text-ink-subtle transition-colors hover:border-primary hover:bg-card hover:text-primary"
    >
      <span className="flex size-12 items-center justify-center rounded-full bg-muted transition-colors group-hover:bg-primary group-hover:text-on-primary">
        <PlusIcon />
      </span>
      <span className="text-sm font-semibold">Add a tool</span>
      <span className="text-xs">Lend something to your neighbors</span>
    </button>
  );
}
