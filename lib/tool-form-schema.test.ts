import { describe, expect, it } from "vitest";
import {
  TOOL_DESCRIPTION_MAX_LENGTH,
  TOOL_IMAGES_MAX,
  TOOL_NAME_MAX_LENGTH,
} from "@/convex/lib/constants";
import { toolFormSchema, toolImagesSchema, type ToolFormInput } from "./tool-form-schema";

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

describe("toolImagesSchema", () => {
  it.each([1, TOOL_IMAGES_MAX])("accepts %i photos", (count) => {
    expect(toolImagesSchema.safeParse(Array.from({ length: count })).success).toBe(true);
  });

  it("asks for at least one photo", () => {
    const result = toolImagesSchema.safeParse([]);

    expect(result.success).toBe(false);
    expect(result.error?.issues[0].message).toMatch(/at least one photo/);
  });

  it(`refuses more than ${TOOL_IMAGES_MAX} photos`, () => {
    expect(toolImagesSchema.safeParse(Array.from({ length: TOOL_IMAGES_MAX + 1 })).success).toBe(
      false,
    );
  });
});
