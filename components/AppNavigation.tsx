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
    <nav aria-label="Main">
      <ul className="-mx-1 flex gap-1 overflow-x-auto text-sm font-medium lg:justify-center">
        {links.map((link) => {
          const isActive = pathname === link.href || pathname.startsWith(`${link.href}/`);
          return (
            <li key={link.href} className="shrink-0">
              {/* The underline grows from the center, so switching menus reads as the
                  indicator moving to the new link. */}
              <Link
                href={link.href}
                aria-current={isActive ? "page" : undefined}
                className={`focus-ring relative block rounded-md px-3 py-3 whitespace-nowrap transition-colors duration-200 after:absolute after:inset-x-3 after:bottom-0 after:h-0.5 after:rounded-full after:bg-primary after:transition-transform after:duration-300 after:ease-out lg:py-5 ${
                  isActive
                    ? "text-primary after:scale-x-100"
                    : "text-ink-muted after:scale-x-0 hover:text-ink"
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
