// Single source of truth for domain enums: imported by the schema, the
// Convex functions and the frontend, so a new value only needs adding here.

export const TOOL_CATEGORIES = [
  "power_tools",
  "hand_tools",
  "garden",
  "kitchen",
  "camping",
  "cleaning",
  "other",
] as const;
export type ToolCategory = (typeof TOOL_CATEGORIES)[number];

export const TOOL_CATEGORY_LABELS: Record<ToolCategory, string> = {
  power_tools: "Power tools",
  hand_tools: "Hand tools",
  garden: "Garden",
  kitchen: "Kitchen",
  camping: "Camping",
  cleaning: "Cleaning",
  other: "Other",
};

export const TOOL_CONDITIONS = ["new", "good", "fair", "worn"] as const;
export type ToolCondition = (typeof TOOL_CONDITIONS)[number];

export const TOOL_CONDITION_LABELS: Record<ToolCondition, string> = {
  new: "New",
  good: "Good",
  fair: "Fair",
  worn: "Worn",
};

export const LOAN_STATUSES = [
  "requested",
  "approved",
  "declined",
  "returned",
  "cancelled",
] as const;
export type LoanStatus = (typeof LOAN_STATUSES)[number];

// Borrower-facing wording: "requested" reads better as "Pending" in the UI.
export const LOAN_STATUS_LABELS: Record<LoanStatus, string> = {
  requested: "Pending",
  approved: "Approved",
  declined: "Declined",
  returned: "Returned",
  cancelled: "Cancelled",
};

export const USER_ROLES = ["user", "admin"] as const;
export type UserRole = (typeof USER_ROLES)[number];

export const USER_ROLE_LABELS: Record<UserRole, string> = {
  user: "Member",
  admin: "Admin",
};

export const AUTOMATION_EVENT_TYPES = ["request_notification", "overdue_reminder"] as const;
export type AutomationEventType = (typeof AUTOMATION_EVENT_TYPES)[number];

export const AUTOMATION_EVENT_STATUSES = ["sent", "failed"] as const;
export type AutomationEventStatus = (typeof AUTOMATION_EVENT_STATUSES)[number];

// Upper bound for the signed-out landing page; it is a teaser, not a catalog.
export const PUBLIC_TOOLS_LIMIT = 50;

// Upper bound for the signed-in catalog. Text filters run on the client over
// this bounded list; past this size the catalog would move to pagination.
export const CATALOG_TOOLS_LIMIT = 100;

// Upper bound for the booked ranges shown in the borrow calendar. Returned
// loans leave the "approved" status, so a tool rarely has more than a few.
export const BOOKED_RANGES_LIMIT = 100;

// Upper bound for "My requests". Newest first, so the requests a borrower acts
// on are always in view; past this size the view would move to pagination.
export const MY_REQUESTS_LIMIT = 100;

// Upper bound for "Incoming requests". Newest first, so pending requests the
// lender has to act on stay in view; past this size it would paginate.
export const INCOMING_REQUESTS_LIMIT = 100;

// How many of a borrower's latest loans a lender sees before deciding on a
// request: enough to show a track record without exposing a full history.
export const BORROWER_HISTORY_LIMIT = 10;

// Upper bound for "My listings"; a neighbor lending more than this would move
// the view to pagination.
export const MY_LISTINGS_LIMIT = 100;

// Upper bounds for the admin views. Admins moderate a single neighborhood, so
// a bounded newest-first list is enough; past this size they would paginate.
export const ADMIN_TOOLS_LIMIT = 100;
export const ADMIN_LOANS_LIMIT = 100;
export const ADMIN_USERS_LIMIT = 100;

// The admin overview summarizes recent activity. Loans are read through
// bounded index ranges, so past this many rows the summary covers only the
// most recent ones and says so; a large deployment would switch to
// @convex-dev/aggregate counters.
export const DASHBOARD_WINDOW_DAYS = 30;
export const ADMIN_DASHBOARD_LOANS_LIMIT = 500;

// Date.prototype.getTimezoneOffset bounds (UTC+14 to UTC-12), in minutes.
export const MIN_TIMEZONE_OFFSET_MINUTES = -14 * 60;
export const MAX_TIMEZONE_OFFSET_MINUTES = 12 * 60;

// Listing text limits, enforced by the tool mutations and mirrored by the
// client form. They keep cards readable and bound what one write can store.
export const TOOL_NAME_MAX_LENGTH = 80;
export const TOOL_DESCRIPTION_MAX_LENGTH = 500;

// The lender's feedback when a tool comes back: a whole-star rating and an
// optional note, shown to future lenders in the borrower's history.
export const RETURN_RATING_MIN = 1;
export const RETURN_RATING_MAX = 5;
export const RETURN_COMMENT_MAX_LENGTH = 500;

// Loan dates are calendar days with no time zone. The server accepts a start
// date as long as it is still "today" somewhere on Earth (UTC-12 is the
// earliest offset), so a borrower late in the evening is never rejected.
export const EARLIEST_UTC_OFFSET_MS = 12 * 60 * 60 * 1000;

export const DAY_MS = 24 * 60 * 60 * 1000;
export const MINUTE_MS = 60 * 1000;

// Signed requests older than this are rejected to block replays.
export const SIGNATURE_MAX_AGE_MS = 5 * 60 * 1000;

// Stable codes carried by every ConvexError, so the UI can map them to
// friendly messages without parsing error text.
export const ERROR_CODES = [
  "UNAUTHENTICATED",
  "INVALID_IDENTITY",
  "INVALID_INPUT",
  "FORBIDDEN",
  "NOT_FOUND",
  "INVALID_TRANSITION",
  "DATE_CONFLICT",
  "TOOL_ON_LOAN",
] as const;
export type ErrorCode = (typeof ERROR_CODES)[number];
