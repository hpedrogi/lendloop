import { render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { AppNavigation } from "./AppNavigation";

const { usePathnameMock } = vi.hoisted(() => ({ usePathnameMock: vi.fn<() => string>() }));

vi.mock("next/navigation", () => ({ usePathname: usePathnameMock }));

describe("AppNavigation", () => {
  beforeEach(() => {
    usePathnameMock.mockReset();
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
});
