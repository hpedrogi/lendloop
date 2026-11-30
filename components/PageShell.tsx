import type { ReactNode } from "react";
import { MAIN_CONTENT_ID } from "@/lib/layout";
import { UserSyncBanner } from "./UserSyncBanner";

// Shared frame for every area: header, sync banner right under it, and the
// focus target the banner returns to after a successful retry.
export function PageShell({
  header,
  footer,
  children,
}: {
  header: ReactNode;
  footer: ReactNode;
  children: ReactNode;
}) {
  return (
    <>
      {header}
      <UserSyncBanner />
      <main
        id={MAIN_CONTENT_ID}
        tabIndex={-1}
        className="flex w-full flex-1 flex-col focus:outline-none"
      >
        {children}
      </main>
      {footer}
    </>
  );
}
