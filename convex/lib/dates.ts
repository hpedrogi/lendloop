import { DAY_MS, EARLIEST_UTC_OFFSET_MS, MINUTE_MS } from "./constants";

// Loans span whole calendar days stored as ISO strings (YYYY-MM-DD). ISO
// strings sort chronologically, so plain string comparison is enough.
export type DateRange = { startDate: string; endDate: string };

const ISO_DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;

export function isIsoDate(value: string): boolean {
  if (!ISO_DATE_PATTERN.test(value)) {
    return false;
  }
  // Round-tripping catches impossible days such as 2026-02-30.
  const parsed = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(parsed.getTime()) && toIsoDate(parsed.getTime()) === value;
}

export function isValidDateRange(startDate: string, endDate: string): boolean {
  return isIsoDate(startDate) && isIsoDate(endDate) && startDate <= endDate;
}

// Inclusive on both ends: returning a tool and lending it again on the same
// day would hand it to two people.
export function rangesOverlap(a: DateRange, b: DateRange): boolean {
  return a.startDate <= b.endDate && b.startDate <= a.endDate;
}

export function toIsoDate(timestampMs: number): string {
  return new Date(timestampMs).toISOString().slice(0, 10);
}

// Midnight UTC of the calendar day, so day arithmetic never crosses a DST jump.
function toUtcMidnight(isoDate: string): number {
  return Date.parse(`${isoDate}T00:00:00Z`);
}

export function addDays(isoDate: string, days: number): string {
  return toIsoDate(toUtcMidnight(isoDate) + days * DAY_MS);
}

// A loan from the 1st to the 3rd keeps the tool for three days.
export function countDaysInclusive(startDate: string, endDate: string): number {
  return (toUtcMidnight(endDate) - toUtcMidnight(startDate)) / DAY_MS + 1;
}

// Time zone offsets follow Date.prototype.getTimezoneOffset: minutes behind
// UTC, so UTC-3 is 180. The server has no time zone of its own, so callers
// that group by "day" pass the viewer's offset.
export function isoDateAtOffset(timestampMs: number, timezoneOffsetMinutes: number): string {
  return toIsoDate(timestampMs - timezoneOffsetMinutes * MINUTE_MS);
}

export function startOfDayAtOffset(isoDate: string, timezoneOffsetMinutes: number): number {
  return toUtcMidnight(isoDate) + timezoneOffsetMinutes * MINUTE_MS;
}

export function earliestBookableDate(nowMs: number): string {
  return toIsoDate(nowMs - EARLIEST_UTC_OFFSET_MS);
}
