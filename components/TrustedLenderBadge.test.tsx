import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { TrustedLenderBadge } from "./TrustedLenderBadge";

describe("TrustedLenderBadge", () => {
  it("names the badge in text, so it does not rely on the icon alone", () => {
    render(<TrustedLenderBadge />);

    expect(screen.getByText("Trusted Lender")).toBeInTheDocument();
  });
});
