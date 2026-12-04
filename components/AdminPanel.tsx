"use client";

import { useQuery } from "convex/react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useState } from "react";
import { useUserSync } from "@/components/providers/UserSync";
import { api } from "@/convex/_generated/api";
import { AdminDashboard } from "./AdminDashboard";
import { AdminListings } from "./AdminListings";
import { AdminLoans } from "./AdminLoans";
import { AdminUsers } from "./AdminUsers";
import { Tabs } from "./Tabs";

const ADMIN_TABS = [
  { id: "overview", label: "Overview" },
  { id: "members", label: "Members" },
  { id: "listings", label: "Listings" },
  { id: "loans", label: "Loans" },
] as const;
type AdminTab = (typeof ADMIN_TABS)[number]["id"];

const TAB_SEARCH_PARAM = "tab";

function isAdminTab(value: string | null): value is AdminTab {
  return ADMIN_TABS.some((tab) => tab.id === value);
}

const DEFAULT_TAB: AdminTab = "overview";

const TAB_DESCRIPTIONS: Record<AdminTab, string> = {
  overview: "How the neighborhood is lending, at a glance.",
  members: "Mark reliable lenders as Trusted Lenders.",
  listings: "Remove listings that break the rules.",
  loans: "Every loan in the neighborhood, newest first.",
};

// The admin queries reject non-admins anyway; checking the role first only
// spares a regular member a wall of permission errors.
export function AdminPanel() {
  const { status } = useUserSync();
  const currentUser = useQuery(api.users.getCurrentUser, status === "synced" ? {} : "skip");
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  // The URL only seeds and mirrors the tab, so a reload or a shared link opens
  // the same view; local state switches instantly without waiting on routing.
  const [activeTab, setActiveTab] = useState<AdminTab>(() => {
    const requestedTab = searchParams.get(TAB_SEARCH_PARAM);
    return isAdminTab(requestedTab) ? requestedTab : DEFAULT_TAB;
  });

  if (currentUser === undefined) {
    return (
      <p className="text-sm text-ink-subtle" aria-live="polite">
        Checking your access…
      </p>
    );
  }

  if (currentUser?.role !== "admin") {
    return (
      <div className="rounded-2xl border border-dashed border-line-strong bg-card px-6 py-10 text-center">
        <h2 className="font-serif text-xl text-ink">Admins only</h2>
        <p className="mt-2 text-sm text-ink-subtle">
          Your account doesn&apos;t have access to these tools.
        </p>
      </div>
    );
  }

  function selectTab(tab: AdminTab) {
    setActiveTab(tab);
    const params = new URLSearchParams(searchParams);
    params.set(TAB_SEARCH_PARAM, tab);
    router.replace(`${pathname}?${params.toString()}`, { scroll: false });
  }

  return (
    <Tabs label="Admin sections" tabs={ADMIN_TABS} activeId={activeTab} onChange={selectTab}>
      <div className="space-y-4">
        <p className="text-sm text-ink-subtle">{TAB_DESCRIPTIONS[activeTab]}</p>
        {activeTab === "overview" && <AdminDashboard onOpenSection={selectTab} />}
        {activeTab === "members" && <AdminUsers />}
        {activeTab === "listings" && <AdminListings />}
        {activeTab === "loans" && <AdminLoans />}
      </div>
    </Tabs>
  );
}
