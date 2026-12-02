import { MyRequestsList } from "@/components/MyRequestsList";
import { PageHeader } from "@/components/PageHeader";

export default function MyRequestsPage() {
  return (
    <section className="space-y-8">
      <PageHeader
        eyebrow="Borrowing"
        title="My requests"
        description="Tools you asked to borrow and the status of each request."
      />
      <MyRequestsList />
    </section>
  );
}
