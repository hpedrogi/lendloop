import { ShieldIcon } from "./HomeIcons";

export function TrustedLenderBadge() {
  return (
    <span className="inline-flex shrink-0 items-center gap-1 rounded-full border border-trusted-line bg-linear-to-br from-trusted-from to-trusted-to px-2.5 py-0.5 text-xs font-semibold text-trusted-fg shadow-sm">
      <ShieldIcon className="size-3.5" />
      Trusted Lender
    </span>
  );
}
