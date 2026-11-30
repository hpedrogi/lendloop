import Link from "next/link";
import { PAGE_CONTAINER_CLASS } from "@/lib/layout";
import { AuthControls } from "./AuthControls";

// In-page anchors to the landing sections; kept here because only the landing uses them.
const SECTION_LINKS = [
  { href: "#catalog", label: "Neighborhood Catalog" },
  { href: "#how-it-works", label: "How it Works" },
  { href: "#security", label: "Trust & Security" },
] as const;

export function HomeHeader() {
  return (
    <header className="sticky top-0 z-40 border-b border-white/10 bg-hero/95 text-white shadow-sm backdrop-blur-md">
      <div className={`${PAGE_CONTAINER_CLASS} flex h-20 items-center justify-between gap-6`}>
        <Link href="/" className="focus-ring-inverse flex flex-col rounded-md">
          <span className="font-serif text-2xl leading-none tracking-tight text-white italic">
            LendLoop
          </span>
          <span className="font-mono text-label-sm font-normal tracking-wider text-primary-fixed-dim/80 uppercase">
            Neighborhood sharing
          </span>
        </Link>
        <nav aria-label="Sections" className="hidden md:block">
          <ul className="flex items-center gap-8 text-sm font-medium text-on-hero-muted">
            {SECTION_LINKS.map((link) => (
              <li key={link.href}>
                <a
                  href={link.href}
                  className="focus-ring-inverse rounded-md transition-colors hover:text-primary-fixed"
                >
                  {link.label}
                </a>
              </li>
            ))}
          </ul>
        </nav>
        <AuthControls variant="inverse" />
      </div>
    </header>
  );
}
