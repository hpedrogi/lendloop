import { z } from "zod";
import {
  TOOL_CATEGORIES,
  TOOL_CONDITIONS,
  TOOL_DESCRIPTION_MAX_LENGTH,
  TOOL_IMAGES_MAX,
  TOOL_IMAGES_MIN,
  TOOL_NAME_MAX_LENGTH,
} from "@/convex/lib/constants";

// Mirrors normalizeToolText in convex/lib/listings.ts so most mistakes are
// caught before a round trip; the server stays the source of truth.
export const toolFormSchema = z.object({
  name: z
    .string()
    .trim()
    .min(1, "Enter a name.")
    .max(TOOL_NAME_MAX_LENGTH, `Keep the name under ${TOOL_NAME_MAX_LENGTH} characters.`),
  category: z.enum(TOOL_CATEGORIES, "Choose a category."),
  condition: z.enum(TOOL_CONDITIONS, "Choose a condition."),
  description: z
    .string()
    .trim()
    .min(1, "Add a short description.")
    .max(
      TOOL_DESCRIPTION_MAX_LENGTH,
      `Keep the description under ${TOOL_DESCRIPTION_MAX_LENGTH} characters.`,
    ),
});

export type ToolFormInput = z.infer<typeof toolFormSchema>;

// What the form holds while being typed: selects start empty, before the
// schema narrows them to a category or condition.
export type ToolFormValues = Record<keyof ToolFormInput, string>;

export const EMPTY_TOOL_FORM: ToolFormValues = {
  name: "",
  category: "",
  condition: "",
  description: "",
};

// Only the count is checked here; type and size are checked when a photo is
// picked, and the server re-checks everything against the stored files.
export const toolImagesSchema = z
  .array(z.unknown())
  .min(TOOL_IMAGES_MIN, "Add at least one photo.")
  .max(TOOL_IMAGES_MAX, `Keep it to ${TOOL_IMAGES_MAX} photos.`);
