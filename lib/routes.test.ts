import { describe, expect, it } from "vitest";
import {
  SIGNED_IN_AREA_PREFIXES,
  SIGNED_IN_HOME_PATH,
  isSignedInAreaPath,
  shouldRedirectToSignedInHome,
} from "./routes";

describe("isSignedInAreaPath", () => {
  it.each(SIGNED_IN_AREA_PREFIXES)("protects %s and its sub-paths", (prefix) => {
    expect(isSignedInAreaPath(prefix)).toBe(true);
    expect(isSignedInAreaPath(`${prefix}/`)).toBe(true);
    expect(isSignedInAreaPath(`${prefix}/some-id`)).toBe(true);
  });

  it("covers every signed-in section of the app", () => {
    expect([...SIGNED_IN_AREA_PREFIXES].sort()).toEqual(
      ["/admin", "/incoming", "/listings", "/requests", "/tools"].sort(),
    );
  });

  it.each(["/", "/sign-in", "/toolshed", "/administrator", "/api/health"])(
    "leaves the public path %s open",
    (path) => {
      expect(isSignedInAreaPath(path)).toBe(false);
    },
  );
});

describe("shouldRedirectToSignedInHome", () => {
  it("sends signed-in users from the landing page to the catalog", () => {
    expect(SIGNED_IN_HOME_PATH).toBe("/tools");
    expect(shouldRedirectToSignedInHome("/", true)).toBe(true);
  });

  it("keeps the landing page for signed-out visitors", () => {
    expect(shouldRedirectToSignedInHome("/", false)).toBe(false);
  });

  it.each(["/tools", "/listings", "/sign-in"])("leaves %s alone", (path) => {
    expect(shouldRedirectToSignedInHome(path, true)).toBe(false);
  });
});
