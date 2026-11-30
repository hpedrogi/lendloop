import { PageHeader } from "@/components/PageHeader";

export default function IncomingRequestsPage() {
  return (
    <section>
      <PageHeader
        eyebrow="Lending"
        title="Incoming requests"
        description="Requests to borrow your tools: approve, decline or mark as returned."
      />
    </section>
  );
}
