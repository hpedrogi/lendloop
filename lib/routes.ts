// Sections that require a Clerk session. proxy.ts uses this list for an
// early redirect; real authorization still happens inside Convex functions.
export const SIGNED_IN_AREA_PREFIXES = [
  "/tools",
  "/listings",
  "/requests",
  "/incoming",
  "/admin",
] as const;

// Matches whole path segments so "/toolshed" is not mistaken for "/tools".
export function isSignedInAreaPath(pathname: string): boolean {
  return SIGNED_IN_AREA_PREFIXES.some(
    (prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`),
  );
}

// Signed-in users land on the catalog: the marketing page has nothing for them.
export const SIGNED_IN_HOME_PATH = "/tools";

export function shouldRedirectToSignedInHome(pathname: string, isSignedIn: boolean): boolean {
  return isSignedIn && pathname === "/";
}
