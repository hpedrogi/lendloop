import type { FunctionReturnType } from "convex/server";
import type { api } from "@/convex/_generated/api";
import type { ToolCategory, UserRole } from "@/convex/lib/constants";

export type AdminUser = FunctionReturnType<typeof api.admin.listUsers>[number];
export type AdminListing = FunctionReturnType<typeof api.admin.listAllTools>[number];
export type AdminLoan = FunctionReturnType<typeof api.admin.listAllLoans>[number];

// Admin lists are bounded server-side, so filtering runs on the client like the
// catalog does. Empty strings mean "no filter", matching an untouched input.
export type TrustFilter = "" | "trusted" | "untrusted";

export type MemberFilters = { query: string; trust: TrustFilter; role: UserRole | "" };
export const EMPTY_MEMBER_FILTERS: MemberFilters = { query: "", trust: "", role: "" };

export type ListingFilters = { query: string; category: ToolCategory | "" };
export const EMPTY_LISTING_FILTERS: ListingFilters = { query: "", category: "" };

export function hasActiveFilters(filters: Record<string, string>): boolean {
  return Object.values(filters).some((value) => value.trim() !== "");
}

// Names of deleted documents arrive as null and simply never match a search.
function matchesQuery(values: (string | null)[], query: string): boolean {
  const normalizedQuery = query.trim().toLowerCase();
  return (
    normalizedQuery === "" ||
    values.some((value) => value !== null && value.toLowerCase().includes(normalizedQuery))
  );
}

export function filterMembers(users: AdminUser[], filters: MemberFilters): AdminUser[] {
  return users.filter(
    (user) =>
      matchesQuery([user.name], filters.query) &&
      (filters.trust === "" || user.isTrustedLender === (filters.trust === "trusted")) &&
      (filters.role === "" || user.role === filters.role),
  );
}

export function filterListings(listings: AdminListing[], filters: ListingFilters): AdminListing[] {
  return listings.filter(
    (listing) =>
      matchesQuery([listing.name, listing.ownerName], filters.query) &&
      (filters.category === "" || listing.category === filters.category),
  );
}

export function filterLoans(loans: AdminLoan[], query: string): AdminLoan[] {
  return loans.filter((loan) =>
    matchesQuery([loan.toolName, loan.borrowerName, loan.lenderName], query),
  );
}
