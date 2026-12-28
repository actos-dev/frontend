"use client";

import type { Post } from "actos";
import { type RefObject, useEffect, useRef } from "react";
import { useSessionStore } from "@/lib/stores/session-store";

/** How long views are collected before they are sent together. */
const SEND_DELAY_MS = 5_000;
/** At least half of a card must stay on screen this long to count as seen. */
const SEEN_MS = 1_000;
/** The backend accepts at most this many posts per list. */
const MAX_BATCH = 100;

type Metric = "impressions" | "opens";

const reported = new Set<string>();
const pending: Record<Metric, Set<string>> = { impressions: new Set(), opens: new Set() };
let timer: ReturnType<typeof setTimeout> | undefined;

/** Raw view count. The installed SDK's types predate it, and older backends omit it. */
export function viewCount(post: Post): number {
  const count = (post as Post & { impressionCount?: number }).impressionCount;
  return typeof count === "number" ? count : 0;
}

/**
 * Queues a view. The backend decides what counts; remembering what was
 * reported only avoids repeating it. A failed report is dropped silently.
 */
export function reportView(metric: Metric, postId: string): void {
  // Signing in makes the reader a new viewer.
  const viewer = useSessionStore.getState().user?.id ?? "";
  const key = `${viewer}|${metric}|${postId}`;
  if (reported.has(key)) return;
  reported.add(key);
  pending[metric].add(postId);
  if (pending[metric].size >= MAX_BATCH) flushViews();
  else timer ??= setTimeout(flushViews, SEND_DELAY_MS);
}

export function flushViews(): void {
  clearTimeout(timer);
  timer = undefined;
  const body = { impressions: [...pending.impressions], opens: [...pending.opens] };
  if (body.impressions.length + body.opens.length === 0) return;
  pending.impressions.clear();
  pending.opens.clear();
  // `keepalive` lets the request finish after the page is closed.
  void fetch("/api/views", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
    keepalive: true,
  }).catch(() => {});
}

if (typeof document !== "undefined") {
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "hidden") flushViews();
  });
}

/** Reports the post as seen once the element has been visible long enough. */
export function useSeenPost(postId: string): RefObject<HTMLElement | null> {
  const ref = useRef<HTMLElement>(null);

  useEffect(() => {
    const target = ref.current;
    if (!target || typeof IntersectionObserver === "undefined") return;

    let seenTimer: ReturnType<typeof setTimeout> | undefined;
    const wait = () => {
      seenTimer = setTimeout(() => {
        // In a background tab the card is laid out but nobody is looking.
        if (document.visibilityState === "hidden") return wait();
        observer.disconnect();
        reportView("impressions", postId);
      }, SEEN_MS);
    };
    const observer = new IntersectionObserver(
      (entries) => {
        clearTimeout(seenTimer);
        if (entries.at(-1)?.isIntersecting) wait();
      },
      { threshold: 0.5 },
    );
    observer.observe(target);
    return () => {
      clearTimeout(seenTimer);
      observer.disconnect();
    };
  }, [postId]);

  return ref;
}
