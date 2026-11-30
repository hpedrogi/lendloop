import { PageHeader } from "@/components/PageHeader";
import { ToolBrowser } from "@/components/ToolBrowser";

export default function AllToolsPage() {
  return (
    <section className="space-y-8">
      <PageHeader
        eyebrow="Neighborhood catalog"
        title="All tools"
        description="Filter by name, category, condition, description or dates, then request a tool for the days you need it."
      />
      <ToolBrowser />
    </section>
  );
}
