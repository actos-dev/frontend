"use client";

import { useEffect, useRef } from "react";
import { useIsOffline } from "@/lib/connectivity";

interface UseInfiniteSentinelOptions {
  enabled: boolean;
  onIntersect: () => Promise<void> | void;
}

/** Observe a small sentinel near the end of a list to request its next page. */
export function useInfiniteSentinel({ enabled, onIntersect }: UseInfiniteSentinelOptions) {
  const sentinelRef = useRef<HTMLDivElement>(null);
  const callbackRef = useRef(onIntersect);
  // Offline, a next-page request cannot finish; observing again on recovery
  // loads it if the sentinel is still in view.
  const offline = useIsOffline();
  const active = enabled && !offline;
  const enabledRef = useRef(active);

  useEffect(() => {
    callbackRef.current = onIntersect;
    enabledRef.current = active;
  }, [active, onIntersect]);

  useEffect(() => {
    const target = sentinelRef.current;
    if (!active || !target || typeof IntersectionObserver === "undefined") return;

    let requestPending = false;
    const observer = new IntersectionObserver(
      (entries) => {
        if (!enabledRef.current || requestPending) return;
        if (entries.some((entry) => entry.isIntersecting)) {
          requestPending = true;
          void Promise.resolve(callbackRef.current()).finally(() => {
            requestPending = false;
          });
        }
      },
      { rootMargin: "600px 0px" },
    );

    observer.observe(target);
    return () => observer.disconnect();
  }, [active]);

  return sentinelRef;
}
