import { render, screen } from "@testing-library/react";
import type { ReactNode } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { HomeCallToAction } from "./HomeCallToAction";

const clerkState = vi.hoisted(() => ({ isSignedIn: false }));

// Minimal stand-ins: <Show> renders by sign-in state and <SignInButton> marks
// its child, so the test can prove the button is wired to Clerk.
vi.mock("@clerk/nextjs", () => ({
  Show: ({ when, children }: { when: "signed-in" | "signed-out"; children: ReactNode }) =>
    (when === "signed-in") === clerkState.isSignedIn ? children : null,
  SignInButton: ({ mode, children }: { mode: string; children: ReactNode }) => (
    <div data-testid="clerk-sign-in" data-mode={mode}>
      {children}
    </div>
  ),
}));

describe("HomeCallToAction", () => {
  beforeEach(() => {
    clerkState.isSignedIn = false;
  });

  it("offers signed-out visitors a Clerk sign-in to lend or borrow", () => {
    render(<HomeCallToAction />);

    const button = screen.getByRole("button", { name: "Sign in to lend or borrow" });
    expect(screen.getByTestId("clerk-sign-in")).toContainElement(button);
    expect(screen.getByTestId("clerk-sign-in")).toHaveAttribute("data-mode", "modal");
  });

  it("sends signed-in users to the tools instead of offering a sign-in", () => {
    clerkState.isSignedIn = true;

    render(<HomeCallToAction />);

    expect(screen.queryByRole("button", { name: /sign in/i })).not.toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Browse all tools" })).toHaveAttribute(
      "href",
      "/tools",
    );
  });
});
