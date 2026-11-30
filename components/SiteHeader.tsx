import Link from "next/link";
import { PAGE_CONTAINER_CLASS } from "@/lib/layout";
import { AuthControls } from "./AuthControls";

export function SiteHeader() {
  return (
    <header className="sticky top-0 z-40 border-b border-line bg-white/80 backdrop-blur-md">
      <div className={`${PAGE_CONTAINER_CLASS} flex h-16 items-center justify-between gap-6`}>
        <Link href="/" className="focus-ring flex flex-col rounded-md">
          <span className="font-serif text-2xl leading-none tracking-tight italic">LendLoop</span>
          <span className="font-mono text-label-sm font-normal tracking-wider text-ink-subtle uppercase">
            Neighborhood sharing
          </span>
        </Link>
        <AuthControls />
      </div>
    </header>
  );
}
