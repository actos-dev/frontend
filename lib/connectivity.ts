"use client";

import { useEffect, useRef, useSyncExternalStore } from "react";

/**
 * Tracks whether this browser can reach the web server.
 *
 * "Offline" means a request never got an HTTP response. Any response, 4xx and
 * 5xx included, proves the server was reached and is handled as an ordinary
 * error by the caller.
 */
export const PROBE_URL = "/healthz";
const PROBE_TIMEOUT_MS = 5_000;
const PROBE_DELAYS_MS = [1_000, 2_000, 4_000, 8_000];

// Chromium, Firefox, undici and Safari wording for a fetch that got no response.
const NETWORK_ERROR_MESSAGE =
  /failed to fetch|fetch failed|networkerror|network error|load failed/i;

let offline = false;
let probe: Promise<boolean> | null = null;
let probeTimer: ReturnType<typeof setTimeout> | null = null;
let probeAttempt = 0;
let unpatchedFetch: typeof fetch | null = null;
const listeners = new Set<() => void>();

export function isOffline(): boolean {
  return offline;
}

export function subscribeConnectivity(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function isNetworkError(error: unknown): boolean {
  return error instanceof TypeError && NETWORK_ERROR_MESSAGE.test(error.message);
}

/** The message for a failed user action: names the connection when that was the cause. */
export function networkAwareMessage(
  error: unknown,
  t: (key: string) => string,
  fallback: string,
): string {
  return isNetworkError(error) ? t("offline.action_failed") : fallback;
}

function clearProbeTimer() {
  if (probeTimer) clearTimeout(probeTimer);
  probeTimer = null;
}

function scheduleProbe() {
  clearProbeTimer();
  const delay = PROBE_DELAYS_MS[Math.min(probeAttempt, PROBE_DELAYS_MS.length - 1)];
  probeTimer = setTimeout(async () => {
    probeAttempt += 1;
    if (!(await checkConnectivity()) && offline) scheduleProbe();
  }, delay);
}

function setOffline(next: boolean) {
  if (offline === next) return;
  offline = next;
  probeAttempt = 0;
  if (next) scheduleProbe();
  else clearProbeTimer();
  for (const listener of [...listeners]) listener();
}

/** Asks the server for any response at all, and updates the shared state. */
export function checkConnectivity(): Promise<boolean> {
  if (probe) return probe;
  const request = unpatchedFetch ?? globalThis.fetch;
  probe = (async () => {
    try {
      await request(PROBE_URL, {
        method: "HEAD",
        cache: "no-store",
        signal: AbortSignal.timeout(PROBE_TIMEOUT_MS),
      });
      setOffline(false);
      return true;
    } catch {
      setOffline(true);
      return false;
    } finally {
      probe = null;
    }
  })();
  return probe;
}

function isSameOrigin(input: RequestInfo | URL): boolean {
  const raw = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
  try {
    return new URL(raw, window.location.href).origin === window.location.origin;
  } catch {
    return false;
  }
}

/**
 * Starts listening for connection loss: browser events, plus every same-origin
 * `fetch` that fails without a response. Returns the matching cleanup, which
 * also resets the state.
 */
export function startConnectivityMonitor(): () => void {
  const originalFetch = window.fetch;
  const boundFetch = originalFetch.bind(window) as typeof fetch;
  unpatchedFetch = boundFetch;

  const observedFetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    try {
      const response = await boundFetch(input, init);
      // A response may come from the HTTP cache, so confirm before clearing.
      if (offline && isSameOrigin(input)) void checkConnectivity();
      return response;
    } catch (error) {
      if (isNetworkError(error) && isSameOrigin(input)) void checkConnectivity();
      throw error;
    }
  }) as typeof fetch;
  window.fetch = observedFetch;

  const handleOffline = () => setOffline(true);
  // `online` only says a network interface is up, not that the server answers.
  const handleOnline = () => void checkConnectivity();
  const handleVisibility = () => {
    if (offline && document.visibilityState === "visible") void checkConnectivity();
  };

  window.addEventListener("offline", handleOffline);
  window.addEventListener("online", handleOnline);
  document.addEventListener("visibilitychange", handleVisibility);
  if (navigator.onLine === false) setOffline(true);

  return () => {
    window.removeEventListener("offline", handleOffline);
    window.removeEventListener("online", handleOnline);
    document.removeEventListener("visibilitychange", handleVisibility);
    if (window.fetch === observedFetch) window.fetch = originalFetch;
    unpatchedFetch = null;
    probe = null;
    setOffline(false);
  };
}

export function useIsOffline(): boolean {
  return useSyncExternalStore(subscribeConnectivity, isOffline, () => false);
}

/** Runs `callback` each time the server becomes reachable again. */
export function useOnReconnect(callback: () => void) {
  const callbackRef = useRef(callback);
  callbackRef.current = callback;

  useEffect(() => {
    let wasOffline = isOffline();
    return subscribeConnectivity(() => {
      const nowOffline = isOffline();
      if (wasOffline && !nowOffline) callbackRef.current();
      wasOffline = nowOffline;
    });
  }, []);
}

/**
 * True when a React Query result has nothing to show because the server cannot
 * be reached: the request is paused, or it failed without a response.
 */
export function isQueryUnreachable(query: {
  data: unknown;
  fetchStatus: string;
  isError: boolean;
  error: unknown;
}): boolean {
  if (query.data !== undefined) return false;
  return query.fetchStatus === "paused" || (query.isError && isNetworkError(query.error));
}
