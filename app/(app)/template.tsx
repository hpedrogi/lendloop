import type { ReactNode } from "react";

// Templates remount on every navigation, so the enter animation replays each
// time the user switches menus (layouts would keep the old element).
export default function SignedInTemplate({ children }: { children: ReactNode }) {
  return <div className="motion-safe:animate-page-enter space-y-8">{children}</div>;
}
