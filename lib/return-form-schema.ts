import { z } from "zod";
import {
  RETURN_COMMENT_MAX_LENGTH,
  RETURN_RATING_MAX,
  RETURN_RATING_MIN,
} from "@/convex/lib/constants";

const RATING_MESSAGE = "Choose a rating.";

// Mirrors normalizeReturnFeedback in convex/lib/feedback.ts so most mistakes
// are caught before a round trip; the server stays the source of truth.
export const returnFormSchema = z.object({
  rating: z
    .number(RATING_MESSAGE)
    .int(RATING_MESSAGE)
    .min(RETURN_RATING_MIN, RATING_MESSAGE)
    .max(RETURN_RATING_MAX, RATING_MESSAGE),
  comment: z
    .string()
    .trim()
    .max(
      RETURN_COMMENT_MAX_LENGTH,
      `Keep the comment under ${RETURN_COMMENT_MAX_LENGTH} characters.`,
    ),
});

// What the form holds while being filled in: no star is picked at first.
export type ReturnFormValues = { rating: number | null; comment: string };
