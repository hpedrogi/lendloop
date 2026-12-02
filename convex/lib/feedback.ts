import { ConvexError } from "convex/values";
import {
  RETURN_COMMENT_MAX_LENGTH,
  RETURN_RATING_MAX,
  RETURN_RATING_MIN,
  type ErrorCode,
} from "./constants";

type ReturnFeedback = { rating: number; comment: string | undefined };

// Validators only check types; the scale, whole stars and the comment length
// are enforced here. A blank comment is stored as no comment at all.
export function normalizeReturnFeedback({ rating, comment }: ReturnFeedback): ReturnFeedback {
  const trimmedComment = comment?.trim() ?? "";
  if (
    !Number.isInteger(rating) ||
    rating < RETURN_RATING_MIN ||
    rating > RETURN_RATING_MAX ||
    trimmedComment.length > RETURN_COMMENT_MAX_LENGTH
  ) {
    throw new ConvexError({ code: "INVALID_INPUT" satisfies ErrorCode });
  }
  return { rating, comment: trimmedComment.length === 0 ? undefined : trimmedComment };
}
