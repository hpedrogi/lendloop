import { UserButton } from "@clerk/nextjs";
import Link from "next/link";
import { PAGE_CONTAINER_CLASS } from "@/lib/layout";
import { SIGNED_IN_HOME_PATH } from "@/lib/routes";
import { AppNavigation } from "./AppNavigation";
import { NotificationBell } from "./NotificationBell";

// Header of the signed-in area: the proxy keeps signed-out visitors out, so
// it only needs the account menu, not the sign-in controls of the landing.
export function SiteHeader() {
  return (
    <header className="sticky top-0 z-40 border-b border-line bg-white/80 backdrop-blur-md">
      <div
        className={`${PAGE_CONTAINER_CLASS} flex flex-wrap items-center justify-between gap-x-6 lg:h-16 lg:flex-nowrap`}
      >
        <Link
          href={SIGNED_IN_HOME_PATH}
          className="focus-ring order-1 flex h-16 flex-col justify-center rounded-md"
        >
          <span className="font-serif text-2xl leading-none tracking-tight italic">LendLoop</span>
          <span className="font-mono text-label-sm font-normal tracking-wider text-ink-subtle uppercase">
            Neighborhood sharing
          </span>
        </Link>
        {/* Below lg the menu wraps to its own row so the links never get squeezed. */}
        <div className="order-3 w-full lg:order-2 lg:w-auto lg:flex-1">
          <AppNavigation />
        </div>
        <div className="order-2 flex items-center gap-3 lg:order-3">
          <NotificationBell />
          <UserButton />
        </div>
      </div>
    </header>
  );
}
