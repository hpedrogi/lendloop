"use client";

import { useQuery } from "convex/react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useUserSync } from "@/components/providers/UserSync";
import { api } from "@/convex/_generated/api";

const NAVIGATION_LINKS = [
  { href: "/tools", label: "All tools" },
  { href: "/listings", label: "My listings" },
  { href: "/requests", label: "My requests" },
  { href: "/incoming", label: "Incoming requests" },
] as const;

const ADMIN_LINK = { href: "/admin", label: "Admin" } as const;

export function AppNavigation() {
  const pathname = usePathname();
  const { status } = useUserSync();
  const currentUser = useQuery(api.users.getCurrentUser, status === "synced" ? {} : "skip");
  // Only a convenience: hiding the link grants nothing, Convex checks the role.
  const links =
    currentUser?.role === "admin" ? [...NAVIGATION_LINKS, ADMIN_LINK] : NAVIGATION_LINKS;

  return (
    <nav aria-label="Main" className="rounded-lg border border-line bg-muted p-1.5">
      <ul className="flex gap-1 overflow-x-auto text-sm font-medium">
        {links.map((link) => {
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
