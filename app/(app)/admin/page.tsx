import { PageHeader } from "@/components/PageHeader";

export default function AdminPage() {
  return (
    <section>
      <PageHeader
        eyebrow="Admin · RBAC"
        title="Admin operations"
        description="Moderate listings, review all loans and mark Trusted Lenders."
      />
    </section>
  );
}
