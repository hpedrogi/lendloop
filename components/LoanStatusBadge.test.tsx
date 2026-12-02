import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { LOAN_STATUSES, LOAN_STATUS_LABELS } from "@/convex/lib/constants";
import { LoanStatusBadge } from "./LoanStatusBadge";

describe("LoanStatusBadge", () => {
  it.each(LOAN_STATUSES)("shows the label for %s", (status) => {
    render(<LoanStatusBadge status={status} />);

    expect(screen.getByText(LOAN_STATUS_LABELS[status])).toBeInTheDocument();
  });
});
