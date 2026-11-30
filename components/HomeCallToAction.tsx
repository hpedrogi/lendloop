"use client";

import { Show, SignInButton } from "@clerk/nextjs";
import Link from "next/link";
import { SIGNED_IN_HOME_PATH } from "@/lib/routes";
import { ArrowIcon } from "./HomeIcons";

const CTA_CLASS =
  "focus-ring-inverse inline-flex items-center justify-center gap-2 rounded-full bg-white px-8 py-4 text-xs font-semibold tracking-wider text-hero uppercase shadow-md transition hover:bg-primary-fixed hover:shadow-lg active:scale-95";

// Signed-in visitors already have an account, so the closing CTA takes them
// into the app instead of offering a sign-in they cannot use.
export function HomeCallToAction() {
  return (
    <>
      <Show when="signed-out">
        <SignInButton
          mode="modal"
          forceRedirectUrl={SIGNED_IN_HOME_PATH}
          signUpForceRedirectUrl={SIGNED_IN_HOME_PATH}
        >
          <button type="button" className={CTA_CLASS}>
            Sign in to lend or borrow
            <ArrowIcon />
          </button>
        </SignInButton>
      </Show>
      <Show when="signed-in">
        <Link href={SIGNED_IN_HOME_PATH} className={CTA_CLASS}>
          Browse all tools
          <ArrowIcon />
        </Link>
      </Show>
    </>
  );
}
