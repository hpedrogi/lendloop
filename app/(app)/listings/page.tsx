import { CurrentlyLent } from "@/components/CurrentlyLent";
import { MyListings } from "@/components/MyListings";
import { PageHeader } from "@/components/PageHeader";

export default function MyListingsPage() {
  return (
    <MyListings
      header={
        <PageHeader
          eyebrow="Lending"
          title="My listings"
          description="Tools you are lending: follow what is out right now, then create, edit and remove listings."
        />
      }
    >
      <CurrentlyLent />
    </MyListings>
  );
}
