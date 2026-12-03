import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useState } from "react";
import { describe, expect, it, vi } from "vitest";
import { Tabs } from "./Tabs";

const TABS = [
  { id: "members", label: "Members" },
  { id: "listings", label: "Listings" },
  { id: "loans", label: "Loans" },
] as const;
type TabId = (typeof TABS)[number]["id"];

function ControlledTabs({ onChange }: { onChange?: (id: TabId) => void }) {
  const [activeId, setActiveId] = useState<TabId>("members");
  return (
    <Tabs
      label="Admin sections"
      tabs={TABS}
      activeId={activeId}
      onChange={(id) => {
        setActiveId(id);
        onChange?.(id);
      }}
    >
      <p>Panel for {activeId}</p>
    </Tabs>
  );
}

describe("Tabs", () => {
  it("renders an accessible tablist with the active tab selected", () => {
    render(<ControlledTabs />);

    expect(screen.getByRole("tablist", { name: "Admin sections" })).toBeInTheDocument();
    const members = screen.getByRole("tab", { name: "Members" });
    expect(members).toHaveAttribute("aria-selected", "true");
    expect(members).toHaveAttribute("tabindex", "0");
    expect(screen.getByRole("tab", { name: "Loans" })).toHaveAttribute("tabindex", "-1");
    expect(screen.getByRole("tabpanel", { name: "Members" })).toHaveTextContent(
      "Panel for members",
    );
  });

  it("switches tabs on click", async () => {
    const onChange = vi.fn();
    render(<ControlledTabs onChange={onChange} />);

    await userEvent.click(screen.getByRole("tab", { name: "Listings" }));

    expect(onChange).toHaveBeenCalledWith("listings");
    expect(screen.getByRole("tab", { name: "Listings" })).toHaveAttribute("aria-selected", "true");
    expect(screen.getByRole("tabpanel", { name: "Listings" })).toHaveTextContent(
      "Panel for listings",
    );
  });

  it("moves with the arrow keys, wrapping around, and focuses the new tab", async () => {
    render(<ControlledTabs />);
    screen.getByRole("tab", { name: "Members" }).focus();

    await userEvent.keyboard("{ArrowLeft}");
    expect(screen.getByRole("tab", { name: "Loans" })).toHaveFocus();
    expect(screen.getByRole("tab", { name: "Loans" })).toHaveAttribute("aria-selected", "true");

    await userEvent.keyboard("{ArrowRight}");
    expect(screen.getByRole("tab", { name: "Members" })).toHaveFocus();
  });

  it("jumps to the first and last tab with Home and End", async () => {
    render(<ControlledTabs />);
    screen.getByRole("tab", { name: "Members" }).focus();

    await userEvent.keyboard("{End}");
    expect(screen.getByRole("tab", { name: "Loans" })).toHaveFocus();

    await userEvent.keyboard("{Home}");
    expect(screen.getByRole("tab", { name: "Members" })).toHaveFocus();
  });
});
