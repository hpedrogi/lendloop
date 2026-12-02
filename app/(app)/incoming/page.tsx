import { IncomingRequests } from "@/components/IncomingRequests";
import { PageHeader } from "@/components/PageHeader";

export default function IncomingRequestsPage() {
  return (
    <section className="space-y-8">
      <PageHeader
        eyebrow="Lending"
        title="Incoming requests"
        description="Requests to borrow your tools: approve, decline or mark as returned."
      />
      <IncomingRequests />
    </section>
  );
}
