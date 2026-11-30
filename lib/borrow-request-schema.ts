import { z } from "zod";
import { isIsoDate } from "@/convex/lib/dates";

export const END_BEFORE_START_MESSAGE = "The end date must be on or after the start date.";

// Mirrors the checks in loans.requestLoan so most mistakes are caught before
// a round trip; the server stays the source of truth.
export function createBorrowRequestSchema(today: string) {
  return z
    .object({
      startDate: z.string().refine(isIsoDate, "Choose a start date."),
      endDate: z.string().refine(isIsoDate, "Choose an end date."),
    })
    .refine((range) => range.startDate >= today, {
      path: ["startDate"],
      message: "The start date can't be in the past.",
    })
    .refine((range) => range.endDate >= range.startDate, {
      path: ["endDate"],
      message: END_BEFORE_START_MESSAGE,
    });
}

export type BorrowRequestInput = z.infer<ReturnType<typeof createBorrowRequestSchema>>;
