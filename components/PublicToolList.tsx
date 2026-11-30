"use client";

import { useQuery } from "convex/react";
import { api } from "@/convex/_generated/api";
import { ToolCatalog } from "./ToolCatalog";

export function PublicToolList() {
  const tools = useQuery(api.tools.listPublic);

  if (tools === undefined) {
    return (
      <p className="text-sm text-ink-subtle" aria-live="polite">
        Loading tools…
      </p>
    );
  }

  return <ToolCatalog tools={tools} />;
}
