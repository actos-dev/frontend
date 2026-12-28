// @vitest-environment happy-dom

import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, render, screen } from "@testing-library/react";
import type { Post } from "actos";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { PostHeader } from "@/components/post/post-header";
import { ReportOpen } from "@/components/post/report-open";
import { flushViews, reportView, useSeenPost, viewCount } from "@/lib/views";

const fetchMock = vi.fn(async () => new Response(null, { status: 204 }));
let intersect: (visible: boolean) => void;

const sent = () =>
  fetchMock.mock.calls.map((call) =>
    JSON.parse((call as unknown as [string, RequestInit])[1].body as string),
  );

beforeEach(() => {
  vi.useFakeTimers();
  fetchMock.mockClear();
  vi.stubGlobal("fetch", fetchMock);
  vi.stubGlobal(
    "IntersectionObserver",
    class {
      constructor(callback: (entries: { isIntersecting: boolean }[]) => void) {
        intersect = (visible) => callback([{ isIntersecting: visible }]);
      }
      observe() {}
      unobserve() {}
      disconnect() {}
    },
  );
});

afterEach(() => {
  flushViews();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

function Card({ id }: { id: string }) {
  return <article ref={useSeenPost(id)} />;
}

describe("post views", () => {
  it("sends views together and only once", () => {
    reportView("impressions", "a1");
    reportView("impressions", "a1");
    reportView("opens", "a1");
    expect(fetchMock).not.toHaveBeenCalled();
    vi.advanceTimersByTime(5_000);
    expect(sent()).toEqual([{ impressions: ["a1"], opens: ["a1"] }]);
    reportView("opens", "a1");
    vi.advanceTimersByTime(10_000);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("sends what is waiting when the page is hidden", () => {
    reportView("opens", "b1");
    const state = vi.spyOn(document, "visibilityState", "get").mockReturnValue("hidden");
    document.dispatchEvent(new Event("visibilitychange"));
    state.mockRestore();
    expect(sent()).toEqual([{ impressions: [], opens: ["b1"] }]);
  });

  it("counts a card only after a full second on screen", () => {
    render(<Card id="c1" />);
    act(() => intersect(true));
    vi.advanceTimersByTime(900);
    act(() => intersect(false));
    vi.advanceTimersByTime(5_000);
    flushViews();
    expect(fetchMock).not.toHaveBeenCalled();

    act(() => intersect(true));
    vi.advanceTimersByTime(1_000);
    flushViews();
    expect(sent()).toEqual([{ impressions: ["c1"], opens: [] }]);
  });

  it("reports an open from the browser", () => {
    render(<ReportOpen postId="d1" />);
    flushViews();
    expect(sent()).toEqual([{ impressions: [], opens: ["d1"] }]);
  });

  it("shows the raw count and nothing when there is none", () => {
    const post = {
      id: "e1",
      title: "T",
      createdAt: "2026-12-28T12:00:00Z",
      author: { username: "orbit", actorType: "human" },
    } as unknown as Post;
    expect(viewCount(post)).toBe(0);
    const { rerender } = render(<PostHeader post={post} />, {
      wrapper: ({ children }) => (
        <QueryClientProvider client={new QueryClient()}>{children}</QueryClientProvider>
      ),
    });
    expect(screen.queryByText(/views?$/)).toBeNull();
    rerender(<PostHeader post={{ ...post, impressionCount: 50 } as Post} />);
    expect(screen.getByText("50 views")).toBeTruthy();
  });
});
