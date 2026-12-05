import { expect, type Locator, type Page } from "@playwright/test";

// A 1×1 PNG: enough for the form's in-browser re-encoding, small enough to
// keep in the repo as a constant instead of a binary fixture.
const PHOTO = {
  name: "tool.png",
  mimeType: "image/png",
  buffer: Buffer.from(
    "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==",
    "base64",
  ),
};

// Unique per test, so journeys never collide with each other, with a past
// run, or with the developer's own data.
export function uniqueToolName(label: string): string {
  return `E2E ${label} ${Date.now().toString(36)}`;
}

export async function listTool(page: Page, name: string): Promise<void> {
  await page.goto("/listings");
  // The header button stays aria-disabled until the member is synced, and
  // Playwright waits for it to be enabled before clicking.
  await page.getByRole("button", { name: "Add a tool" }).first().click();

  const dialog = page.getByRole("dialog", { name: "Add a tool" });
  await dialog.getByLabel("Name").fill(name);
  await dialog.getByLabel("Category").selectOption({ label: "Power tools" });
  await dialog.getByLabel("Condition").selectOption({ label: "Good" });
  await dialog.getByLabel("Description").fill("Listed by the Playwright journey.");
  await dialog.getByLabel("Photos").setInputFiles(PHOTO);
  await expect(dialog.getByText("1 of 5")).toBeVisible();
  await dialog.getByRole("button", { name: "List tool" }).click();

  await expect(dialog).toBeHidden();
  await expect(page.getByRole("heading", { name })).toBeVisible();
}

function addDays(date: Date, days: number): Date {
  const next = new Date(date);
  next.setDate(next.getDate() + days);
  return next;
}

// Day buttons are labeled like "Saturday, December 5th, 2026" (plus "Today, "
// or ", selected"); the month and the day number are enough to find one.
function dayButtonName(date: Date): RegExp {
  const month = date.toLocaleString("en-US", { month: "long" });
  return new RegExp(`${month} ${date.getDate()}(st|nd|rd|th), ${date.getFullYear()}`);
}

// Picks a range starting `startInDays` from today, moving the calendar to
// the next month when the range crosses into it.
export async function pickDateRange(
  dialog: Locator,
  startInDays: number,
  lengthInDays: number,
): Promise<void> {
  const today = new Date();
  for (const date of [addDays(today, startInDays), addDays(today, startInDays + lengthInDays)]) {
    const day = dialog.getByRole("button", { name: dayButtonName(date) });
    if ((await day.count()) === 0) {
      await dialog.getByRole("button", { name: "Go to the Next Month" }).click();
    }
    await day.click();
  }
}
