import { render, screen } from "@testing-library/react";
import { useQuery } from "convex/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { useUserSync, type UserSyncStatus } from "@/components/providers/UserSync";
import type { UserRole } from "@/convex/lib/constants";
import { AppNavigation } from "./AppNavigation";

const { usePathnameMock } = vi.hoisted(() => ({ usePathnameMock: vi.fn<() => string>() }));

vi.mock("next/navigation", () => ({ usePathname: usePathnameMock }));
vi.mock("convex/react", () => ({ useQuery: vi.fn() }));
vi.mock("@/components/providers/UserSync", () => ({ useUserSync: vi.fn() }));

function mockCurrentUser(role: UserRole | null, status: UserSyncStatus = "synced") {
  vi.mocked(useUserSync).mockReturnValue({ status, errorMessage: null, retry: vi.fn() });
  vi.mocked(useQuery).mockReturnValue(role === null ? null : { role });
}

describe("AppNavigation", () => {
  beforeEach(() => {
    usePathnameMock.mockReset();
    vi.mocked(useQuery).mockReset();
    mockCurrentUser("user");
  });

  it("links to every signed-in view", () => {
    usePathnameMock.mockReturnValue("/tools");
    render(<AppNavigation />);

    const navigation = screen.getByRole("navigation", { name: "Main" });
    expect(navigation).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "All tools" })).toHaveAttribute("href", "/tools");
    expect(screen.getByRole("link", { name: "My listings" })).toHaveAttribute("href", "/listings");
    expect(screen.getByRole("link", { name: "My requests" })).toHaveAttribute("href", "/requests");
    expect(screen.getByRole("link", { name: "Incoming requests" })).toHaveAttribute(
      "href",
      "/incoming",
    );
  });

  it("marks only the current view with aria-current, including nested routes", () => {
    usePathnameMock.mockReturnValue("/listings/abc");
    render(<AppNavigation />);

    expect(screen.getByRole("link", { name: "My listings" })).toHaveAttribute(
      "aria-current",
      "page",
    );
    expect(screen.getByRole("link", { name: "All tools" })).not.toHaveAttribute("aria-current");
  });

  it("hides the admin link from regular members", () => {
    usePathnameMock.mockReturnValue("/tools");
    render(<AppNavigation />);

    expect(screen.queryByRole("link", { name: "Admin" })).not.toBeInTheDocument();
  });

  it("shows the admin link to admins", () => {
    usePathnameMock.mockReturnValue("/admin");
    mockCurrentUser("admin");
    render(<AppNavigation />);

    expect(screen.getByRole("link", { name: "Admin" })).toHaveAttribute("aria-current", "page");
  });

  it("does not ask for the profile before it is synced", () => {
    usePathnameMock.mockReturnValue("/tools");
    mockCurrentUser(null, "syncing");
    render(<AppNavigation />);

    expect(vi.mocked(useQuery)).toHaveBeenCalledWith(expect.anything(), "skip");
    expect(screen.queryByRole("link", { name: "Admin" })).not.toBeInTheDocument();
  });
});
