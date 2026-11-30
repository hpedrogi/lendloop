import { PAGE_CONTAINER_CLASS } from "@/lib/layout";

export function SiteFooter() {
  return (
    <footer className="mt-16 border-t border-line bg-card">
      <div
        className={`${PAGE_CONTAINER_CLASS} flex flex-col gap-2 py-8 text-sm text-ink-subtle sm:flex-row sm:items-center sm:justify-between`}
      >
        <p>
          <span className="font-serif text-base text-ink italic">LendLoop</span> — neighborhood tool
          lending.
        </p>
        <p className="font-mono text-xs">Clerk · Convex · n8n</p>
      </div>
    </footer>
  );
}
