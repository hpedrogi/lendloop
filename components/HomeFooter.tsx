import Link from "next/link";
import { PAGE_CONTAINER_CLASS } from "@/lib/layout";

// Only links that lead somewhere real: landing anchors and the signed-in
// sections (proxy.ts sends signed-out visitors to sign in first).
const FOOTER_COLUMNS = [
  {
    title: "Neighborhood",
    links: [{ href: "#catalog", label: "Catalog directory" }],
  },
  {
    title: "Protocol",
    links: [
      { href: "#how-it-works", label: "How borrowing works" },
      { href: "#security", label: "Trust & security" },
    ],
  },
  {
    title: "Account",
    links: [
      { href: "/tools", label: "All tools" },
      { href: "/listings", label: "My listings" },
      { href: "/requests", label: "My requests" },
    ],
  },
] as const;

export function HomeFooter() {
  return (
    <footer className="border-t border-white/10 bg-hero-deep text-white">
      <div
        className={`${PAGE_CONTAINER_CLASS} grid grid-cols-1 gap-10 border-b border-white/10 pt-16 pb-12 md:grid-cols-2 lg:grid-cols-5`}
      >
        <div className="flex flex-col gap-4 lg:col-span-2">
          <p className="font-serif text-2xl text-white italic">LendLoop</p>
          <p className="max-w-sm text-xs leading-relaxed text-on-hero-subtle">
            Neighborhood tool lending. Built with the Next.js App Router, Clerk authentication,
            Convex reactive data and n8n automations.
          </p>
        </div>
        {FOOTER_COLUMNS.map((column) => (
          <nav key={column.title} aria-label={column.title} className="flex flex-col gap-3">
            <p className="font-mono text-xs tracking-wider text-primary-fixed/80 uppercase">
              {column.title}
            </p>
            <ul className="flex flex-col gap-3">
              {column.links.map((link) => (
                <li key={link.href}>
                  {link.href.startsWith("#") ? (
                    <a href={link.href} className={FOOTER_LINK_CLASS}>
                      {link.label}
                    </a>
                  ) : (
                    <Link href={link.href} className={FOOTER_LINK_CLASS}>
                      {link.label}
                    </Link>
                  )}
                </li>
              ))}
            </ul>
          </nav>
        ))}
      </div>
      <p className={`${PAGE_CONTAINER_CLASS} py-8 text-xs text-on-hero-subtle`}>
        LendLoop — borrow from your neighbors.
      </p>
    </footer>
  );
}

const FOOTER_LINK_CLASS =
  "focus-ring-inverse rounded-sm text-xs text-on-hero-muted transition-colors hover:text-white";
