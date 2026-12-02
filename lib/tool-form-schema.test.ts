import { describe, expect, it } from "vitest";
import { TOOL_DESCRIPTION_MAX_LENGTH, TOOL_NAME_MAX_LENGTH } from "@/convex/lib/constants";
import { toolFormSchema, type ToolFormInput } from "./tool-form-schema";

const VALID: ToolFormInput = {
  name: "Cordless drill",
  category: "power_tools",
  condition: "good",
  description: "18V with two batteries.",
};

function firstIssuePath(input: Record<string, string>) {
  const result = toolFormSchema.safeParse(input);
  return result.success ? null : result.error.issues[0].path;
}

describe("toolFormSchema", () => {
  it("accepts a complete listing and trims its text", () => {
    const result = toolFormSchema.safeParse({ ...VALID, name: "  Cordless drill " });

    expect(result.success && result.data).toEqual(VALID);
  });

  it.each([
    ["a blank name", { name: "   " }, ["name"]],
    ["a name over the limit", { name: "x".repeat(TOOL_NAME_MAX_LENGTH + 1) }, ["name"]],
    ["a blank description", { description: "" }, ["description"]],
    [
      "a description over the limit",
      { description: "x".repeat(TOOL_DESCRIPTION_MAX_LENGTH + 1) },
      ["description"],
    ],
    ["an unknown category", { category: "weapons" }, ["category"]],
    ["an unknown condition", { condition: "mint" }, ["condition"]],
  ])("rejects %s", (_case, override, path) => {
    expect(firstIssuePath({ ...VALID, ...override })).toEqual(path);
  });
});
