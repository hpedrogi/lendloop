"use client";

import { Show, SignInButton, UserButton } from "@clerk/nextjs";
import Link from "next/link";
import { SIGNED_IN_HOME_PATH } from "@/lib/routes";

// "inverse" is for the dark landing header, where the light-surface colors lack contrast.
const VARIANT_CLASSES = {
  default: {
    signIn: "focus-ring bg-primary text-on-primary shadow-button-highlight hover:bg-primary-hover",
    link: "focus-ring text-ink-muted hover:text-primary",
    icon: "text-on-primary",
  },
  inverse: {
    signIn: "focus-ring-inverse bg-white text-hero shadow-sm hover:bg-primary-fixed",
    link: "focus-ring-inverse text-on-hero-muted hover:text-primary-fixed",
    icon: "text-primary",
  },
} as const;

export function AuthControls({ variant = "default" }: { variant?: keyof typeof VARIANT_CLASSES }) {
  const classes = VARIANT_CLASSES[variant];

  return (
    <div className="flex items-center gap-4">
      <Show when="signed-out">
        <SignInButton
          mode="modal"
          forceRedirectUrl={SIGNED_IN_HOME_PATH}
          signUpForceRedirectUrl={SIGNED_IN_HOME_PATH}
        >
          <button
            type="button"
            className={`${classes.signIn} inline-flex h-10 items-center gap-2.5 rounded-full px-5 whitespace-nowrap text-xs font-semibold tracking-wide uppercase transition hover:shadow-md active:scale-95`}
          >
            <ProfileIcon className={classes.icon} />
            Sign in to lend or borrow
          </button>
        </SignInButton>
      </Show>
      <Show when="signed-in">
        <Link
          href={SIGNED_IN_HOME_PATH}
          className={`${classes.link} rounded-md text-sm font-medium transition-colors`}
        >
          Browse tools
        </Link>
        <UserButton />
      </Show>
    </div>
  );
}

// Filled profile glyph from the design reference; decorative next to the label.
function ProfileIcon({ className }: { className: string }) {
  return (
    <svg aria-hidden="true" viewBox="0 0 24 24" className={`size-3.5 fill-current ${className}`}>
      <path d="M12 2C6.48 2 2 6.48 2 12s4.48 10 10 10 10-4.48 10-10S17.52 2 12 2zm0 3c1.66 0 3 1.34 3 3s-1.34 3-3 3-3-1.34-3-3 1.34-3 3-3zm0 14.2c-2.5 0-4.71-1.28-6-3.22.03-1.99 4-3.08 6-3.08 1.99 0 5.97 1.09 6 3.08-1.29 1.94-3.5 3.22-6 3.22z" />
    </svg>
  );
}
