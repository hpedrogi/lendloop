import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { formatLocalIsoDate } from "@/lib/local-date";
import { DailyRequestsChart } from "./DailyRequestsChart";

const DAYS = [
  { date: "2026-11-30", count: 0 },
  { date: "2026-12-01", count: 3 },
  { date: "2026-12-02", count: 1 },
];

describe("DailyRequestsChart", () => {
  it("offers the same numbers as a table for screen readers", () => {
    render(<DailyRequestsChart days={DAYS} />);

    const table = screen.getByRole("table", { name: "Requests per day" });
    const rows = within(table).getAllByRole("row").slice(1);
    expect(rows).toHaveLength(DAYS.length);
    expect(within(rows[1]).getByText(formatLocalIsoDate("2026-12-01"))).toBeInTheDocument();
    expect(within(rows[1]).getByText("3")).toBeInTheDocument();
  });

  it("labels each bar with its day and count", () => {
    render(<DailyRequestsChart days={DAYS} />);

    expect(
      screen.getByRole("img", { name: `${formatLocalIsoDate("2026-12-01")}: 3 requests` }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("img", { name: `${formatLocalIsoDate("2026-12-02")}: 1 request` }),
    ).toBeInTheDocument();
  });

  it("says so when the period had no requests", () => {
    render(<DailyRequestsChart days={DAYS.map((day) => ({ ...day, count: 0 }))} />);

    expect(screen.getByText(/no requests in this period/i)).toBeInTheDocument();
  });

  it("opens a day's details from its bar", async () => {
    const onSelectDay = vi.fn();
    render(<DailyRequestsChart days={DAYS} onSelectDay={onSelectDay} />);

    await userEvent.click(
      screen.getByRole("button", { name: `${formatLocalIsoDate("2026-12-01")}: 3 requests` }),
    );

    expect(onSelectDay).toHaveBeenCalledWith("2026-12-01");
  });

  it("does not offer details for a day without requests", () => {
    render(<DailyRequestsChart days={DAYS} onSelectDay={vi.fn()} />);

    expect(screen.getAllByRole("button")).toHaveLength(2);
    expect(
      screen.getByRole("img", { name: `${formatLocalIsoDate("2026-11-30")}: 0 requests` }),
    ).toBeInTheDocument();
  });
});
