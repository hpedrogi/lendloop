const SECOND_MS = 1000;
const MINUTE_MS = 60 * SECOND_MS;
const HOUR_MS = 60 * MINUTE_MS;
const DAY_MS = 24 * HOUR_MS;
const MONTH_MS = 30 * DAY_MS;
const YEAR_MS = 365 * DAY_MS;

// Under this, the exact number of seconds is noise.
const JUST_NOW_MS = 45 * SECOND_MS;

const UNITS: [Intl.RelativeTimeFormatUnit, number][] = [
  ["year", YEAR_MS],
  ["month", MONTH_MS],
  ["day", DAY_MS],
  ["hour", HOUR_MS],
  ["minute", MINUTE_MS],
];

// English on purpose: the phrase sits inside English copy ("Reminder sent
// 2 days ago"), so the user's locale would produce a mixed-language sentence.
const formatter = new Intl.RelativeTimeFormat("en", { numeric: "auto" });

export function formatRelativeTime(timestampMs: number, nowMs: number): string {
  const elapsedMs = timestampMs - nowMs;
  if (Math.abs(elapsedMs) < JUST_NOW_MS) {
    return "just now";
  }
  const [unit, unitMs] =
    UNITS.find(([, size]) => Math.abs(elapsedMs) >= size) ?? UNITS[UNITS.length - 1];
  return formatter.format(Math.round(elapsedMs / unitMs), unit);
}
