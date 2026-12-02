// The borrower thinks in their own calendar, so "today" on the client is the
// local day, not the UTC one.
export function toLocalIsoDate(date: Date): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

// Inverse of toLocalIsoDate: midnight of that calendar day in local time, so
// a calendar widget shows the same day the server stored.
export function fromLocalIsoDate(isoDate: string): Date {
  const [year, month, day] = isoDate.split("-").map(Number);
  return new Date(year, month - 1, day);
}

export function formatLocalIsoDate(isoDate: string): string {
  return fromLocalIsoDate(isoDate).toLocaleDateString(undefined, { dateStyle: "medium" });
}

// For server timestamps (e.g. when a request was sent): shown as the day it
// was in the viewer's own time zone, in the same style as loan dates.
export function formatTimestampDate(timestamp: number): string {
  return new Date(timestamp).toLocaleDateString(undefined, { dateStyle: "medium" });
}
