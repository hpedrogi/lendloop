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

export const AUTOMATION_EVENT_TYPES = [
  "request_notification",
  "loan_started_reminder",
  "due_soon_reminder",
  "overdue_reminder",
] as const;
export type AutomationEventType = (typeof AUTOMATION_EVENT_TYPES)[number];

// The automation events n8n writes back itself; notifications are recorded by
// Convex, so n8n may never file one.
export const REMINDER_EVENT_TYPES = [
  "loan_started_reminder",
  "due_soon_reminder",
  "overdue_reminder",
] as const;
export type ReminderEventType = (typeof REMINDER_EVENT_TYPES)[number];

// Reminder schedule: one notice on the day the loan starts, then, relative to
// the end date, a heads-up the day before and a nudge every two days once two
// days late.
export const DUE_SOON_REMINDER_DAYS_BEFORE = 1;
export const OVERDUE_REMINDER_FIRST_DAYS_AFTER = 2;
export const OVERDUE_REMINDER_INTERVAL_DAYS = 2;

// The automation steps shown for each lent item, in the order they happen.
export const LOAN_LIFECYCLE_STEPS = [
  "request_received",
  "request_approved",
  "loan_started",
  "due_soon_reminder",
  "overdue_reminder",
] as const;
export type LoanLifecycleStep = (typeof LOAN_LIFECYCLE_STEPS)[number];

// "pending" covers a delivery in progress and a reminder not due yet;
// "skipped" is a reminder whose window closed without a run (n8n was down).
export const LIFECYCLE_STEP_STATUSES = ["sent", "failed", "pending", "skipped"] as const;
export type LifecycleStepStatus = (typeof LIFECYCLE_STEP_STATUSES)[number];

// Who hears about each loan status: the lender learns about a new request,
// the borrower about everything the lender (or a removal) decided.
export const NOTIFICATION_RECIPIENT_ROLES = ["lender", "borrower"] as const;
export type NotificationRecipientRole = (typeof NOTIFICATION_RECIPIENT_ROLES)[number];

export const NOTIFICATION_RECIPIENT_BY_STATUS: Record<LoanStatus, NotificationRecipientRole> = {
  requested: "lender",
  approved: "borrower",
  declined: "borrower",
  returned: "borrower",
  cancelled: "borrower",
};

export const LOAN_NOTIFICATION_EVENT = "loan.status_changed" as const;

// Most recent automation events shown on each loan row; older ones stay in
// the table for audits but would only clutter the list.
export const LOAN_ACTIVITY_LIMIT = 3;

// How each automation event reads in the loan lists ("Approval notice sent").
export const NOTIFICATION_NOTICE_LABELS: Record<LoanStatus, string> = {
  requested: "Request notice",
  approved: "Approval notice",
  declined: "Decline notice",
  returned: "Return confirmation",
  cancelled: "Cancellation notice",
};
export const GENERIC_NOTIFICATION_LABEL = "Notification";
export const LOAN_STARTED_REMINDER_LABEL = "Loan start reminder";
export const DUE_SOON_REMINDER_LABEL = "Due-soon reminder";
export const OVERDUE_REMINDER_LABEL = "Overdue reminder";

// How each automation type reads in the admin error log.
export const AUTOMATION_EVENT_TYPE_LABELS: Record<AutomationEventType, string> = {
  request_notification: "Request notification",
  loan_started_reminder: LOAN_STARTED_REMINDER_LABEL,
  due_soon_reminder: DUE_SOON_REMINDER_LABEL,
  overdue_reminder: OVERDUE_REMINDER_LABEL,
};

// In-app notifications (the header bell). One type per loan status change,
// so the UI can pick the wording and the screen to open without parsing text.
export const NOTIFICATION_TYPES = [
  "request_received",
  "request_approved",
  "request_declined",
  "loan_returned",
  "request_cancelled",
  "loan_started_reminder",
  "due_soon_reminder",
  "overdue_reminder",
] as const;
export type NotificationType = (typeof NOTIFICATION_TYPES)[number];

export const NOTIFICATION_TYPE_BY_STATUS: Record<LoanStatus, NotificationType> = {
  requested: "request_received",
  approved: "request_approved",
  declined: "request_declined",
  returned: "loan_returned",
  cancelled: "request_cancelled",
};

// The bell shows the latest few; older ones only matter through the loan lists.
export const NOTIFICATIONS_LIMIT = 10;
// Counting is bounded: past this the badge reads "9+" instead of scanning more rows.
export const UNREAD_NOTIFICATIONS_CAP = 9;
// "Mark all as read" patches at most this many per call; any rest stays unread
// and is cleared by the next click, keeping the mutation within limits.
export const MARK_ALL_NOTIFICATIONS_BATCH = 100;

export const AUTOMATION_EVENT_STATUSES = ["sent", "failed"] as const;
export type AutomationEventStatus = (typeof AUTOMATION_EVENT_STATUSES)[number];

// Why an automation attempt failed, kept as a closed set so the log never
// stores free-form error text (which could echo a payload or a secret).
export const AUTOMATION_FAILURE_REASONS = [
  "http_error",
  "network_error",
  "not_configured",
  "reported_by_n8n",
] as const;
export type AutomationFailureReason = (typeof AUTOMATION_FAILURE_REASONS)[number];

export const AUTOMATION_FAILURE_REASON_LABELS: Record<AutomationFailureReason, string> = {
  http_error: "HTTP error",
  network_error: "Network error",
  not_configured: "Webhook not configured",
  reported_by_n8n: "Reported by n8n",
};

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
// "My requests" shows what the borrower is waiting for or holding right now.
export const MY_REQUESTS_STATUSES = [
  "requested",
  "approved",
] as const satisfies readonly LoanStatus[];

// Upper bound for "Incoming requests". Newest first, so pending requests the
// lender has to act on stay in view; past this size it would paginate.
export const INCOMING_REQUESTS_LIMIT = 100;

// How many of a borrower's latest loans a lender sees before deciding on a
// request: enough to show a track record without exposing a full history.
export const BORROWER_HISTORY_LIMIT = 10;

// Upper bound for the "Currently lent" section of "My listings": approved
// loans only, so it stays far below the number of listings.
export const LENT_ITEMS_LIMIT = 100;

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

// Automation health reads events and failed attempts from the same window,
// bounded like the loans above; the error log shows only the latest entries.
export const AUTOMATION_HEALTH_ROWS_LIMIT = 500;
export const AUTOMATION_FAILURE_LOG_LIMIT = 8;
export const AUTOMATION_DETAILS_LIMIT = 100;
// One loan sees a handful of notices and a reminder every two days while
// overdue, so this covers months of history.
export const LOAN_AUTOMATION_LIMIT = 50;

// The automation health cards an admin can open, one per count.
export const AUTOMATION_DETAIL_KINDS = [
  "delivered",
  "queued",
  "failed",
  "failed_attempts",
  "reminders_today",
  "reminders_tomorrow",
] as const;
export type AutomationDetailKind = (typeof AUTOMATION_DETAIL_KINDS)[number];

// Where one automation stands: delivered or failed for good, failed but
// waiting for a retry, or a reminder that the next run will send.
export const AUTOMATION_DETAIL_OUTCOMES = ["sent", "failed", "queued", "scheduled"] as const;
export type AutomationDetailOutcome = (typeof AUTOMATION_DETAIL_OUTCOMES)[number];

// The overview counts members, listings and loans up to this many rows each
// and shows "500+" past it, like the other bounded admin reads.
export const ADMIN_TOTALS_LIMIT = 500;

// Date.prototype.getTimezoneOffset bounds (UTC+14 to UTC-12), in minutes.
export const MIN_TIMEZONE_OFFSET_MINUTES = -14 * 60;
export const MAX_TIMEZONE_OFFSET_MINUTES = 12 * 60;

// Listing text limits, enforced by the tool mutations and mirrored by the
// client form. They keep cards readable and bound what one write can store.
export const TOOL_NAME_MAX_LENGTH = 80;
export const TOOL_DESCRIPTION_MAX_LENGTH = 500;

// Listing photos: at least one so every card has a picture, at most a few so
// one listing cannot hoard storage. The first photo is the cover.
export const TOOL_IMAGES_MIN = 1;
export const TOOL_IMAGES_MAX = 5;
// Checked by the server against the stored file, after the client re-encodes it.
export const TOOL_IMAGE_MAX_BYTES = 5 * 1024 * 1024;
// Originals above this are refused before decoding, so a huge file cannot
// freeze the browser; re-encoding then brings accepted ones under the limit.
export const TOOL_IMAGE_SOURCE_MAX_BYTES = 20 * 1024 * 1024;
export const TOOL_IMAGE_TYPES = ["image/jpeg", "image/png", "image/webp"] as const;
// Longest side after re-encoding: sharp on a card, small enough to upload fast.
export const TOOL_IMAGE_MAX_DIMENSION = 1600;
// Re-encoding to JPEG works in every browser; this quality keeps photos sharp
// at roughly a tenth of a phone original.
export const TOOL_IMAGE_JPEG_QUALITY = 0.85;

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

// Headers carrying the HMAC signature in both directions (Convex <-> n8n).
// HTTP header names are case-insensitive; n8n receives them lowercased.
export const TIMESTAMP_HEADER = "X-LendLoop-Timestamp";
export const SIGNATURE_HEADER = "X-LendLoop-Signature";

// Convex -> n8n delivery: attempts include the first call, and each retry
// waits longer so a restarting n8n has time to come back.
export const NOTIFICATION_MAX_ATTEMPTS = 3;
export const NOTIFICATION_RETRY_DELAYS_MS = [30 * 1000, 2 * 60 * 1000] as const;

// n8n fetches due reminders in one call; past this many it catches up on the
// next daily run, since reminded loans drop out of the list.
export const REMINDERS_BATCH_LIMIT = 100;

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
  "INVALID_IMAGE",
] as const;
export type ErrorCode = (typeof ERROR_CODES)[number];

// Playwright's test accounts. Clerk treats "+clerk_test" addresses as test
// users (no real email is sent) and rejects the .test TLD, so they use
// example.com, which is reserved too (RFC 2606) and skipped by n8n's
// test-address guard. The E2E teardown deletes only accounts whose email ends
// with this, so a wrong id can never remove a real member.
export const E2E_EMAIL_SUFFIX = "+clerk_test@example.com";
