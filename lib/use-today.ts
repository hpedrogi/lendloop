"use client";

import { useSyncExternalStore } from "react";
import { toLocalIsoDate } from "./local-date";

function subscribe(): () => void {
  return () => {};
}

// The server has no idea of the user's time zone, so "today" is only known
// after hydration; null on the server keeps the markup deterministic.
export function useToday(): string | null {
  return useSyncExternalStore(
    subscribe,
    () => toLocalIsoDate(new Date()),
    () => null,
  );
}
