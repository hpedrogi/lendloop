import { ConvexError } from "convex/values";
import { TOOL_DESCRIPTION_MAX_LENGTH, TOOL_NAME_MAX_LENGTH, type ErrorCode } from "./constants";

type ToolText = { name: string; description: string };

// Validators only check types; length and blank checks live here so create
// and update apply exactly the same rules.
export function normalizeToolText({ name, description }: ToolText): ToolText {
  const trimmed = { name: name.trim(), description: description.trim() };
  if (
    trimmed.name.length === 0 ||
    trimmed.name.length > TOOL_NAME_MAX_LENGTH ||
    trimmed.description.length === 0 ||
    trimmed.description.length > TOOL_DESCRIPTION_MAX_LENGTH
  ) {
    throw new ConvexError({ code: "INVALID_INPUT" satisfies ErrorCode });
  }
  return trimmed;
}
