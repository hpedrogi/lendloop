"use client";

import { useEffect, useRef, useState } from "react";
import { useUserSync } from "@/components/providers/UserSync";
import { MAIN_CONTENT_ID, PAGE_CONTAINER_CLASS } from "@/lib/layout";

// A failed profile sync leaves every signed-in action broken, so it is shown
// site-wide right under the header instead of on a single page.
export function UserSyncBanner() {
  const { status, errorMessage, retry } = useUserSync();
  const [isRetrying, setIsRetrying] = useState(false);
  const shouldFocusMainRef = useRef(false);

  // Adjusting state during render (not in an effect): once the retry settles,
  // the button goes back to its normal state.
  if (isRetrying && status !== "syncing") {
    setIsRetrying(false);
  }

  // When a retry succeeds the banner unmounts with the focused button inside
  // it; moving focus to the main content keeps keyboard users in place.
  useEffect(() => {
    if (status === "syncing") {
      return;
    }
    if (status === "synced" && shouldFocusMainRef.current) {
      document.getElementById(MAIN_CONTENT_ID)?.focus();
    }
    shouldFocusMainRef.current = false;
  }, [status]);

  if (status !== "error" && !isRetrying) {
    return null;
  }

  function handleRetry() {
    if (isRetrying) {
      return;
    }
    shouldFocusMainRef.current = true;
    setIsRetrying(true);
    retry();
  }

  return (
    <div
      role="alert"
      aria-busy={isRetrying}
      className="border-b border-error/30 bg-error-container text-on-error-container"
    >
      <div
        className={`${PAGE_CONTAINER_CLASS} flex flex-col gap-3 py-3 text-sm sm:flex-row sm:items-center sm:justify-between`}
      >
        <p>
          <span className="font-semibold">We couldn&apos;t set up your profile.</span>{" "}
          {errorMessage}
        </p>
        {/* aria-disabled instead of disabled: a disabled button drops focus. */}
        <button
          type="button"
          onClick={handleRetry}
          aria-disabled={isRetrying || undefined}
          className="focus-ring inline-flex h-9 shrink-0 items-center self-start rounded-md border border-error/40 bg-card px-4 font-medium text-error transition-colors hover:bg-muted aria-disabled:cursor-wait aria-disabled:opacity-70 sm:self-auto"
        >
          {isRetrying ? "Retrying…" : "Try again"}
        </button>
      </div>
    </div>
  );
}
