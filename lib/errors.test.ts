import { ConvexError } from "convex/values";
import { describe, expect, it } from "vitest";
import { ERROR_CODES } from "@/convex/lib/constants";
import { GENERIC_ERROR_MESSAGE, getErrorCode, getErrorMessage } from "./errors";

describe("getErrorCode", () => {
  it.each(ERROR_CODES)("returns %s from a ConvexError carrying that code", (code) => {
    expect(getErrorCode(new ConvexError({ code }))).toBe(code);
  });

  it.each([
    ["an unknown code", new ConvexError({ code: "SOMETHING_ELSE" })],
    ["non-object data", new ConvexError("FORBIDDEN")],
    ["a plain Error", new Error("FORBIDDEN")],
    ["a non-Error value", "FORBIDDEN"],
    ["null", null],
  ])("returns null for %s", (_label, error) => {
    expect(getErrorCode(error)).toBeNull();
  });
});

describe("getErrorMessage", () => {
  it.each(ERROR_CODES)("maps %s to a dedicated friendly message", (code) => {
    const message = getErrorMessage(new ConvexError({ code }));

    expect(message).not.toBe(GENERIC_ERROR_MESSAGE);
    expect(message).not.toContain(code);
  });

  it("explains a missing email in terms the user can act on", () => {
    expect(getErrorMessage(new ConvexError({ code: "INVALID_IDENTITY" }))).toMatch(/email/i);
  });

  it.each([
    ["an unknown code", new ConvexError({ code: "SOMETHING_ELSE" })],
    ["a plain Error", new Error("network down")],
    ["a non-Error value", 42],
  ])("falls back to the generic message for %s", (_label, error) => {
    expect(getErrorMessage(error)).toBe(GENERIC_ERROR_MESSAGE);
  });
});
