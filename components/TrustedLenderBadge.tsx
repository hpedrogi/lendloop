import { ShieldIcon } from "./HomeIcons";

const LABEL = "Trusted Lender";

// "icon" is for tight spots (catalog cards): the label stays in the DOM for
// screen readers and the badge expands to show it on hover or keyboard focus.
export function TrustedLenderBadge({ variant = "full" }: { variant?: "full" | "icon" }) {
  if (variant === "icon") {
    // Row-reversed so the shield stays pinned to the corner while the label
    // slides open towards the left.
    return (
      <span
        tabIndex={0}
        className="group/trusted focus-ring inline-flex h-8 flex-row-reverse items-center rounded-full border border-trusted-line bg-linear-to-br from-trusted-from to-trusted-to px-2 text-trusted-fg shadow-sm"
      >
        <ShieldIcon className="size-4 shrink-0" />
        <span className="max-w-0 overflow-hidden text-xs font-semibold whitespace-nowrap opacity-0 transition-all duration-300 ease-out group-hover/trusted:max-w-32 group-hover/trusted:pr-1.5 group-hover/trusted:opacity-100 group-focus-visible/trusted:max-w-32 group-focus-visible/trusted:pr-1.5 group-focus-visible/trusted:opacity-100 motion-reduce:transition-none">
          {LABEL}
        </span>
      </span>
    );
  }

  return (
    <span className="inline-flex shrink-0 items-center gap-1 rounded-full border border-trusted-line bg-linear-to-br from-trusted-from to-trusted-to px-2.5 py-0.5 text-xs font-semibold text-trusted-fg shadow-sm">
      <ShieldIcon className="size-3.5" />
      {LABEL}
    </span>
  );
}
