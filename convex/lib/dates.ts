import { EARLIEST_UTC_OFFSET_MS } from "./constants";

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

export function earliestBookableDate(nowMs: number): string {
  return toIsoDate(nowMs - EARLIEST_UTC_OFFSET_MS);
}
