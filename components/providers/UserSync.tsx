"use client";

import { useConvexAuth, useMutation } from "convex/react";
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";
import { api } from "@/convex/_generated/api";
import { getErrorCode, getErrorMessage } from "@/lib/errors";

export type UserSyncStatus = "idle" | "syncing" | "synced" | "error";

export type UserSyncState = {
  status: UserSyncStatus;
  errorMessage: string | null;
  retry: () => void;
};

type SyncOutcome = {
  attempt: number;
  status: "synced" | "error";
  errorMessage: string | null;
};

const UserSyncContext = createContext<UserSyncState | null>(null);

// Mirrors the Clerk user into Convex once per session, so server functions
// can resolve the caller's role and ownership by their JWT subject, and lets
// the UI tell "still syncing" apart from "sync failed".
export function UserSyncProvider({ children }: { children: ReactNode }) {
  const { isLoading, isAuthenticated } = useConvexAuth();
  const syncCurrentUser = useMutation(api.users.syncCurrentUser);
  const isSignedIn = !isLoading && isAuthenticated;

  // Each attempt is tagged so a late result from an old session or an earlier
  // try never overwrites the current status.
  const [attempt, setAttempt] = useState(0);
  const [outcome, setOutcome] = useState<SyncOutcome | null>(null);
  const [wasSignedIn, setWasSignedIn] = useState(false);

  // Adjusting state during render (not in an effect) when the session flips,
  // so signing in as another account on the same tab triggers a fresh sync.
  if (isSignedIn !== wasSignedIn) {
    setWasSignedIn(isSignedIn);
    setAttempt((current) => current + 1);
  }

  useEffect(() => {
    if (!isSignedIn) {
      return;
    }
    let isCurrent = true;
    syncCurrentUser({}).then(
      () => {
        if (isCurrent) {
          setOutcome({ attempt, status: "synced", errorMessage: null });
        }
      },
      (error: unknown) => {
        console.error(JSON.stringify({ event: "user_sync_failed", code: getErrorCode(error) }));
        if (isCurrent) {
          setOutcome({ attempt, status: "error", errorMessage: getErrorMessage(error) });
        }
      },
    );
    return () => {
      isCurrent = false;
    };
  }, [isSignedIn, attempt, syncCurrentUser]);

  const retry = useCallback(() => setAttempt((current) => current + 1), []);

  const value = useMemo<UserSyncState>(() => {
    if (!isSignedIn) {
      return { status: "idle", errorMessage: null, retry };
    }
    if (outcome === null || outcome.attempt !== attempt) {
      return { status: "syncing", errorMessage: null, retry };
    }
    return { status: outcome.status, errorMessage: outcome.errorMessage, retry };
  }, [isSignedIn, outcome, attempt, retry]);

  return <UserSyncContext.Provider value={value}>{children}</UserSyncContext.Provider>;
}

export function useUserSync(): UserSyncState {
  const state = useContext(UserSyncContext);
  if (state === null) {
    throw new Error("useUserSync must be used inside <UserSyncProvider>.");
  }
  return state;
}
