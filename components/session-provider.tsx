"use client";

import { useEffect } from "react";
import { useOnReconnect } from "@/lib/connectivity";
import { useInboxPoll } from "@/lib/hooks/use-inbox-poll";
import { useSessionStore } from "@/lib/stores/session-store";

interface SessionProviderProps {
  children: React.ReactNode;
}

export function SessionProvider({ children }: SessionProviderProps) {
  const checkSession = useSessionStore((state) => state.checkSession);

  useEffect(() => {
    // Recheck session status upon client hydration
    checkSession();
  }, [checkSession]);

  // The first check may have run while the server was unreachable.
  useOnReconnect(() => {
    if (useSessionStore.getState().status === "idle") checkSession();
  });

  // Activate visibility-aware polling for authenticated sessions (Plan §Faz 13)
  useInboxPoll();

  return <>{children}</>;
}
