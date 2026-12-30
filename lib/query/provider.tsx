"use client";

import { QueryClientProvider } from "@tanstack/react-query";
import { type ReactNode, useState } from "react";
import { ConnectivityMonitor } from "@/components/offline/connectivity-monitor";
import { OfflineBanner } from "@/components/offline/offline-banner";
import { makeQueryClient } from "@/lib/query/client";

export function QueryProvider({ children }: { children: ReactNode }) {
  const [client] = useState(makeQueryClient);
  return (
    <QueryClientProvider client={client}>
      <ConnectivityMonitor />
      {children}
      <OfflineBanner />
    </QueryClientProvider>
  );
}
