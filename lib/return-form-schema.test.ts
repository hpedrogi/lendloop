import { describe, expect, it } from "vitest";
import {
  RETURN_COMMENT_MAX_LENGTH,
  RETURN_RATING_MAX,
  RETURN_RATING_MIN,
} from "@/convex/lib/constants";
import { returnFormSchema } from "./return-form-schema";

describe("returnFormSchema", () => {
  it("accepts a rating with a comment and trims the comment", () => {
    const result = returnFormSchema.safeParse({ rating: 4, comment: "  All good.  " });

    expect(result.success && result.data).toEqual({ rating: 4, comment: "All good." });
  });

  it("accepts a rating without a comment", () => {
    const result = returnFormSchema.safeParse({ rating: RETURN_RATING_MAX, comment: "" });

    expect(result.success).toBe(true);
  });

  it.each([
    ["no rating", { rating: null, comment: "" }],
    ["a rating below the scale", { rating: RETURN_RATING_MIN - 1, comment: "" }],
    ["a rating above the scale", { rating: RETURN_RATING_MAX + 1, comment: "" }],
  ])("rejects %s with a message on the rating", (_label, input) => {
    const result = returnFormSchema.safeParse(input);

    expect(result.success).toBe(false);
    expect(result.error?.issues[0].path).toEqual(["rating"]);
    expect(result.error?.issues[0].message).toBe("Choose a rating.");
  });

  it("rejects a comment over the limit", () => {
    const result = returnFormSchema.safeParse({
      rating: 3,
      comment: "x".repeat(RETURN_COMMENT_MAX_LENGTH + 1),
    });

    expect(result.error?.issues[0].path).toEqual(["comment"]);
  });
});
