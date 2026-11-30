"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

const NAVIGATION_LINKS = [
  { href: "/tools", label: "All tools" },
  { href: "/listings", label: "My listings" },
  { href: "/requests", label: "My requests" },
  { href: "/incoming", label: "Incoming requests" },
] as const;

export function AppNavigation() {
  const pathname = usePathname();

  return (
    <nav aria-label="Main" className="rounded-lg border border-line bg-muted p-1.5">
      <ul className="flex gap-1 overflow-x-auto text-sm font-medium">
        {NAVIGATION_LINKS.map((link) => {
          const isActive = pathname === link.href || pathname.startsWith(`${link.href}/`);
          return (
            <li key={link.href} className="shrink-0">
              <Link
                href={link.href}
                aria-current={isActive ? "page" : undefined}
                className={`focus-ring block rounded-md px-4 py-2 transition-colors ${
                  isActive
                    ? "bg-card text-primary shadow-popover"
                    : "text-ink-muted hover:bg-card/60 hover:text-ink"
                }`}
              >
                {link.label}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
