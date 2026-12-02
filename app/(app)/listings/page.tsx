import { MyListings } from "@/components/MyListings";
import { PageHeader } from "@/components/PageHeader";

export default function MyListingsPage() {
  return (
    <section className="space-y-8">
      <PageHeader
        eyebrow="Lending"
        title="My listings"
        description="Tools you are lending: create, edit and remove them."
      />
      <MyListings />
    </section>
  );
}
