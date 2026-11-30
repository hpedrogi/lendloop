import { clerkMiddleware } from "@clerk/nextjs/server";
import { NextResponse } from "next/server";
import {
  SIGNED_IN_HOME_PATH,
  isSignedInAreaPath,
  shouldRedirectToSignedInHome,
} from "@/lib/routes";

// Optimistic checks only: they route visitors to the right area.
// Authorization (ownership, admin role) is enforced inside Convex functions.
export default clerkMiddleware(async (auth, request) => {
  const { pathname } = request.nextUrl;

  if (isSignedInAreaPath(pathname)) {
    await auth.protect();
    return;
  }

  const { isAuthenticated } = await auth();
  if (shouldRedirectToSignedInHome(pathname, isAuthenticated)) {
    return NextResponse.redirect(new URL(SIGNED_IN_HOME_PATH, request.url));
  }
});

export const config = {
  matcher: [
    // Skip Next.js internals and static files unless found in search params.
    "/((?!_next|[^?]*\\.(?:html?|css|js(?!on)|jpe?g|webp|png|gif|svg|ttf|woff2?|ico|csv|docx?|xlsx?|zip|webmanifest)).*)",
    "/(api|trpc)(.*)",
  ],
};
