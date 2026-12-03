import { Suspense } from "react";
import { AdminPanel } from "@/components/AdminPanel";
import { PageHeader } from "@/components/PageHeader";

export default function AdminPage() {
  return (
    <section className="space-y-8">
      <PageHeader
        eyebrow="Admin · RBAC"
        title="Admin operations"
        description="Moderate listings, review all loans and mark Trusted Lenders."
      />
      {/* AdminPanel reads the URL search params, which Next 16 requires behind Suspense. */}
      <Suspense fallback={<p className="text-sm text-ink-subtle">Loading admin tools…</p>}>
        <AdminPanel />
      </Suspense>
    </section>
  );
}
