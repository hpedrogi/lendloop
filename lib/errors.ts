import { ConvexError } from "convex/values";
import { ERROR_CODES, type ErrorCode } from "@/convex/lib/constants";

export const GENERIC_ERROR_MESSAGE = "Something went wrong. Please try again.";

const ERROR_MESSAGES: Record<ErrorCode, string> = {
  UNAUTHENTICATED: "Your session has expired. Please sign in again.",
  INVALID_IDENTITY:
    "We couldn't read an email address from your account. Add a primary email in your account settings, then try again.",
  INVALID_INPUT: "Some of the details you entered are not valid. Check them and try again.",
  FORBIDDEN: "You don't have permission to do that.",
  NOT_FOUND: "We couldn't find what you were looking for. It may have been removed.",
  INVALID_TRANSITION: "This request has already changed. Refresh to see its current status.",
  DATE_CONFLICT: "This tool is already booked for some of those dates. Try another range.",
  TOOL_ON_LOAN:
    "This tool is out on an approved loan. You can remove it once it has been returned.",
  INVALID_IMAGE:
    "One of the photos could not be used. Add 1 to 5 JPEG, PNG or WebP photos and try again.",
};

function isErrorCode(value: unknown): value is ErrorCode {
  return typeof value === "string" && (ERROR_CODES as readonly string[]).includes(value);
}

export function getErrorCode(error: unknown): ErrorCode | null {
  if (!(error instanceof ConvexError)) {
    return null;
  }
  const data: unknown = error.data;
  if (typeof data !== "object" || data === null || !("code" in data)) {
    return null;
  }
  return isErrorCode(data.code) ? data.code : null;
}

export function getErrorMessage(error: unknown): string {
  const code = getErrorCode(error);
  return code === null ? GENERIC_ERROR_MESSAGE : ERROR_MESSAGES[code];
}
