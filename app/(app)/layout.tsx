import type { ReactNode } from "react";
import { AppNavigation } from "@/components/AppNavigation";
import { PageShell } from "@/components/PageShell";
import { SiteFooter } from "@/components/SiteFooter";
import { SiteHeader } from "@/components/SiteHeader";
import { PAGE_CONTAINER_CLASS } from "@/lib/layout";

export default function SignedInLayout({ children }: { children: ReactNode }) {
  return (
    <PageShell header={<SiteHeader />} footer={<SiteFooter />}>
      <div className={`${PAGE_CONTAINER_CLASS} space-y-8 py-8 sm:py-10`}>
        <AppNavigation />
        {children}
      </div>
    </PageShell>
  );
}
