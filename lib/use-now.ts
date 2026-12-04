"use client";

import { useSyncExternalStore } from "react";

const TICK_MS = 60 * 1000;

function subscribe(onTick: () => void): () => void {
  const interval = setInterval(onTick, TICK_MS);
  return () => clearInterval(interval);
}

// Rounded to the minute so the snapshot stays stable between renders and
// relative times ("5 minutes ago") move forward once a minute. Null on the
// server, like useToday, so the markup does not depend on the server clock.
function getMinute(): number {
  return Math.floor(Date.now() / TICK_MS) * TICK_MS;
}

export function useNow(): number | null {
  return useSyncExternalStore(subscribe, getMinute, () => null);
}
