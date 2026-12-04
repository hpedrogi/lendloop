import type { ReactNode } from "react";
import { PageShell } from "@/components/PageShell";
import { SiteFooter } from "@/components/SiteFooter";
import { SiteHeader } from "@/components/SiteHeader";
import { PAGE_CONTAINER_CLASS } from "@/lib/layout";

export default function SignedInLayout({ children }: { children: ReactNode }) {
  return (
    <PageShell header={<SiteHeader />} footer={<SiteFooter />}>
      <div className={`${PAGE_CONTAINER_CLASS} py-8 sm:py-10`}>{children}</div>
    </PageShell>
  );
}
