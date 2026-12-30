"use client";

import { onlineManager } from "@tanstack/react-query";
import { useEffect } from "react";
import { isOffline, startConnectivityMonitor, subscribeConnectivity } from "@/lib/connectivity";

/**
 * Feeds the connectivity state into React Query, so queries pause while the
 * server is unreachable and resume or refetch by themselves afterwards.
 */
export function ConnectivityMonitor() {
  useEffect(() => {
    onlineManager.setEventListener((setOnline) =>
      subscribeConnectivity(() => setOnline(!isOffline())),
    );
    return startConnectivityMonitor();
  }, []);

  return null;
}
