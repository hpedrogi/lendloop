import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useQuery } from "convex/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { useUserSync, type UserSyncStatus } from "@/components/providers/UserSync";
import type { UserRole } from "@/convex/lib/constants";
import { AdminPanel } from "./AdminPanel";

const { replaceMock, searchParamsMock } = vi.hoisted(() => ({
  replaceMock: vi.fn(),
  searchParamsMock: { current: new URLSearchParams() },
}));

vi.mock("next/navigation", () => ({
  usePathname: () => "/admin",
  useRouter: () => ({ replace: replaceMock }),
  useSearchParams: () => searchParamsMock.current,
}));
vi.mock("convex/react", () => ({ useQuery: vi.fn() }));
vi.mock("@/components/providers/UserSync", () => ({ useUserSync: vi.fn() }));
// The sections have their own suites; here they only prove what gets rendered.
vi.mock("./AdminDashboard", () => ({ AdminDashboard: () => <p>Overview section</p> }));
vi.mock("./AdminUsers", () => ({ AdminUsers: () => <p>Members section</p> }));
vi.mock("./AdminListings", () => ({ AdminListings: () => <p>Listings section</p> }));
vi.mock("./AdminLoans", () => ({ AdminLoans: () => <p>Loans section</p> }));

function mockCaller(status: UserSyncStatus, role: UserRole | null | undefined) {
  vi.mocked(useUserSync).mockReturnValue({ status, errorMessage: null, retry: vi.fn() });
  vi.mocked(useQuery).mockReturnValue(role === null || role === undefined ? role : { role });
}

describe("AdminPanel", () => {
  beforeEach(() => {
    vi.mocked(useQuery).mockReset();
    replaceMock.mockReset();
    searchParamsMock.current = new URLSearchParams();
  });

  it("opens on the Overview tab and mounts only that section", () => {
    mockCaller("synced", "admin");
    render(<AdminPanel />);

    expect(screen.getByRole("tab", { name: "Overview" })).toHaveAttribute("aria-selected", "true");
    expect(screen.getAllByRole("tab")[0]).toHaveAccessibleName("Overview");
    expect(screen.getByText("Overview section")).toBeInTheDocument();
    expect(screen.queryByText("Members section")).not.toBeInTheDocument();
    expect(screen.queryByText("Listings section")).not.toBeInTheDocument();
    expect(screen.queryByText("Loans section")).not.toBeInTheDocument();
  });

  it("opens the tab named in the URL", () => {
    searchParamsMock.current = new URLSearchParams("tab=loans");
    mockCaller("synced", "admin");
    render(<AdminPanel />);

    expect(screen.getByRole("tab", { name: "Loans" })).toHaveAttribute("aria-selected", "true");
    expect(screen.getByText("Loans section")).toBeInTheDocument();
  });

  it("falls back to Overview for an unknown tab in the URL", () => {
    searchParamsMock.current = new URLSearchParams("tab=secrets");
    mockCaller("synced", "admin");
    render(<AdminPanel />);

    expect(screen.getByText("Overview section")).toBeInTheDocument();
  });

  it("switches tabs and keeps the choice in the URL", async () => {
    mockCaller("synced", "admin");
    render(<AdminPanel />);

    await userEvent.click(screen.getByRole("tab", { name: "Listings" }));

    expect(screen.getByText("Listings section")).toBeInTheDocument();
    expect(replaceMock).toHaveBeenCalledWith("/admin?tab=listings", { scroll: false });
  });

  it("tells a regular member the page is for admins only", () => {
    mockCaller("synced", "user");
    render(<AdminPanel />);

    expect(screen.getByRole("heading", { name: "Admins only" })).toBeInTheDocument();
    expect(screen.queryByRole("tablist")).not.toBeInTheDocument();
  });

  it("shows a loading state while the profile is syncing", () => {
    mockCaller("syncing", undefined);
    render(<AdminPanel />);

    expect(screen.getByText(/checking your access/i)).toBeInTheDocument();
    expect(vi.mocked(useQuery)).toHaveBeenCalledWith(expect.anything(), "skip");
    expect(screen.queryByRole("tablist")).not.toBeInTheDocument();
  });
});
