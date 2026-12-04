import { describe, expect, it } from "vitest";
import type { Id } from "@/convex/_generated/dataModel";
import {
  EMPTY_LISTING_FILTERS,
  EMPTY_MEMBER_FILTERS,
  filterListings,
  filterLoans,
  filterMembers,
  hasActiveFilters,
  type AdminListing,
  type AdminLoan,
  type AdminUser,
} from "./admin-filters";

const MIA: AdminUser = {
  _id: "user_mia" as Id<"users">,
  name: "Mia Member",
  role: "user",
  isTrustedLender: true,
  activeListings: 2,
  memberSince: 0,
};
const ADA: AdminUser = {
  ...MIA,
  _id: "user_ada" as Id<"users">,
  name: "Ada Admin",
  role: "admin",
  isTrustedLender: false,
};
const TOM: AdminUser = {
  ...MIA,
  _id: "user_tom" as Id<"users">,
  name: "Tom Plain",
  isTrustedLender: false,
};

const DRILL: AdminListing = {
  _id: "tool_drill" as Id<"tools">,
  name: "Cordless drill",
  category: "power_tools",
  condition: "good",
  description: "",
  imageUrls: [],
  ownerName: "Mia Member",
  isOwnerTrusted: true,
};
const TENT: AdminListing = {
  ...DRILL,
  _id: "tool_tent" as Id<"tools">,
  name: "Family tent",
  category: "camping",
  ownerName: "Tom Plain",
};
const ORPHAN: AdminListing = {
  ...DRILL,
  _id: "tool_orphan" as Id<"tools">,
  name: "Old ladder",
  category: "hand_tools",
  ownerName: null,
};

const TENT_LOAN: AdminLoan = {
  _id: "loan_tent" as Id<"loans">,
  requestedAt: 0,
  startDate: "2026-12-10",
  endDate: "2026-12-12",
  status: "approved",
  toolName: "Family tent",
  toolCategory: "camping",
  toolImageUrl: null,
  borrowerName: "Ana Borrower",
  lenderName: "Tom Plain",
  activity: [],
};
const ORPHAN_LOAN: AdminLoan = {
  ...TENT_LOAN,
  _id: "loan_orphan" as Id<"loans">,
  toolName: null,
  toolCategory: null,
  borrowerName: null,
  lenderName: "Mia Member",
};

const ids = (rows: { _id: string }[]) => rows.map((row) => row._id);

describe("filterMembers", () => {
  const members = [MIA, ADA, TOM];

  it("keeps everyone when no filter is set", () => {
    expect(filterMembers(members, EMPTY_MEMBER_FILTERS)).toEqual(members);
  });

  it("matches the name case-insensitively and ignores surrounding spaces", () => {
    expect(ids(filterMembers(members, { ...EMPTY_MEMBER_FILTERS, query: "  mIA " }))).toEqual([
      MIA._id,
    ]);
  });

  it("filters by trust", () => {
    expect(ids(filterMembers(members, { ...EMPTY_MEMBER_FILTERS, trust: "trusted" }))).toEqual([
      MIA._id,
    ]);
    expect(ids(filterMembers(members, { ...EMPTY_MEMBER_FILTERS, trust: "untrusted" }))).toEqual([
      ADA._id,
      TOM._id,
    ]);
  });

  it("filters by role", () => {
    expect(ids(filterMembers(members, { ...EMPTY_MEMBER_FILTERS, role: "admin" }))).toEqual([
      ADA._id,
    ]);
  });

  it("combines filters", () => {
    expect(filterMembers(members, { query: "mia", trust: "untrusted", role: "" })).toEqual([]);
  });
});

describe("filterListings", () => {
  const listings = [DRILL, TENT, ORPHAN];

  it("keeps every listing when no filter is set", () => {
    expect(filterListings(listings, EMPTY_LISTING_FILTERS)).toEqual(listings);
  });

  it("matches the tool name", () => {
    expect(ids(filterListings(listings, { ...EMPTY_LISTING_FILTERS, query: "DRILL" }))).toEqual([
      DRILL._id,
    ]);
  });

  it("matches the owner name and skips listings without an owner", () => {
    expect(ids(filterListings(listings, { ...EMPTY_LISTING_FILTERS, query: "tom" }))).toEqual([
      TENT._id,
    ]);
  });

  it("filters by category and combines it with the text", () => {
    expect(
      ids(filterListings(listings, { ...EMPTY_LISTING_FILTERS, category: "camping" })),
    ).toEqual([TENT._id]);
    expect(filterListings(listings, { query: "drill", category: "camping" })).toEqual([]);
  });
});

describe("filterLoans", () => {
  const loans = [TENT_LOAN, ORPHAN_LOAN];

  it("keeps every loan for a blank query", () => {
    expect(filterLoans(loans, "   ")).toEqual(loans);
  });

  it("matches the tool, borrower or lender name", () => {
    expect(ids(filterLoans(loans, "tent"))).toEqual([TENT_LOAN._id]);
    expect(ids(filterLoans(loans, "ana"))).toEqual([TENT_LOAN._id]);
    expect(ids(filterLoans(loans, "mia"))).toEqual([ORPHAN_LOAN._id]);
  });
});

describe("hasActiveFilters", () => {
  it("is false for untouched filters and true once any value is set", () => {
    expect(hasActiveFilters(EMPTY_MEMBER_FILTERS)).toBe(false);
    expect(hasActiveFilters({ ...EMPTY_MEMBER_FILTERS, query: " " })).toBe(false);
    expect(hasActiveFilters({ ...EMPTY_MEMBER_FILTERS, role: "admin" })).toBe(true);
  });
});
