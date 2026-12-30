// @vitest-environment happy-dom

import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import type { Post } from "actos";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { CommentForm } from "@/components/comments/comment-form";
import { FeedStream } from "@/components/feed/feed-stream";
import { PostCard } from "@/components/feed/post-card";
import { toast } from "@/components/ui/toast";
import {
  checkConnectivity,
  isNetworkError,
  isOffline,
  startConnectivityMonitor,
} from "@/lib/connectivity";
import { QueryProvider } from "@/lib/query/provider";
import { useSessionStore } from "@/lib/stores/session-store";
import en from "@/messages/en.json";
import tr from "@/messages/tr.json";
import { MOCK_FEED_POSTS } from "./fixtures/feed";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), prefetch: vi.fn(), refresh: vi.fn() }),
  usePathname: () => "/",
  useSearchParams: () => new URLSearchParams(),
}));

vi.mock("@/components/ui/toast", () => ({
  toast: { success: vi.fn(), error: vi.fn(), info: vi.fn() },
}));

const post: Post = { ...MOCK_FEED_POSTS[0], id: "c_offline_1", title: "Cached post", score: 5 };

/** A stand-in network that can be switched off, like the real one. */
let down = false;
let feedStatus = 200;

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status });
}

const network = vi.fn(async (input: RequestInfo | URL) => {
  if (down) throw new TypeError("Failed to fetch");
  const url = String(input);
  if (url.startsWith("/api/feed")) {
    return feedStatus === 200
      ? json({ ok: true, items: [post], nextCursor: null })
      : json({ ok: false, code: "INTERNAL", detail: "Server broke" }, feedStatus);
  }
  return json({ ok: true });
});

const originalFetch = window.fetch;

beforeEach(() => {
  down = false;
  feedStatus = 200;
  window.fetch = network as typeof fetch;
  useSessionStore.setState({ user: null, status: "unauthenticated", unreadCount: 0 });
});

afterEach(() => {
  cleanup();
  window.fetch = originalFetch;
  vi.clearAllMocks();
});

const goOffline = () => {
  down = true;
  window.dispatchEvent(new Event("offline"));
};

const goOnline = () => {
  down = false;
  window.dispatchEvent(new Event("online"));
};

describe("offline detection", () => {
  let stop: () => void;
  beforeEach(() => {
    stop = startConnectivityMonitor();
  });
  afterEach(() => stop());

  it("treats a request without any response as offline", async () => {
    down = true;
    await expect(fetch("/api/feed")).rejects.toThrow("Failed to fetch");
    await waitFor(() => expect(isOffline()).toBe(true));
  });

  it("does not treat 4xx or 5xx responses as offline", async () => {
    for (const status of [401, 404, 500, 503]) {
      feedStatus = status;
      await fetch("/api/feed");
    }
    expect(isOffline()).toBe(false);
  });

  it("ignores aborted requests and failures of other origins", async () => {
    network.mockRejectedValueOnce(new DOMException("aborted", "AbortError"));
    await expect(fetch("/api/feed")).rejects.toThrow("aborted");
    network.mockRejectedValueOnce(new TypeError("Failed to fetch"));
    await expect(fetch("https://elsewhere.example/x")).rejects.toThrow();
    expect(network).toHaveBeenCalledTimes(2);
    expect(isOffline()).toBe(false);
    expect(isNetworkError(new TypeError("x is not a function"))).toBe(false);
  });

  it("recovers by itself by probing until the server answers", async () => {
    down = true;
    await checkConnectivity();
    expect(isOffline()).toBe(true);
    down = false;
    await waitFor(() => expect(isOffline()).toBe(false), { timeout: 3000 });
  });

  it("follows the browser offline and online events", async () => {
    goOffline();
    expect(isOffline()).toBe(true);
    goOnline();
    await waitFor(() => expect(isOffline()).toBe(false));
  });
});

describe("offline UI", () => {
  const feed = (props: Partial<React.ComponentProps<typeof FeedStream>> = {}) => (
    <QueryProvider>
      <FeedStream {...props} />
    </QueryProvider>
  );

  it("replaces the loading skeleton with a retry state and recovers on retry", async () => {
    down = true;
    render(feed());

    await screen.findByTestId("offline-state", {}, { timeout: 3000 });
    expect(screen.getByTestId("offline-banner")).toBeDefined();

    const retry = screen.getAllByRole("button", { name: en.offline.retry })[0];
    retry.focus();
    expect(document.activeElement).toBe(retry);

    down = false;
    fireEvent.click(retry);
    expect(await screen.findByText("Cached post")).toBeDefined();
    expect(screen.queryByTestId("offline-banner")).toBeNull();
  });

  it("loads by itself once the connection returns", async () => {
    down = true;
    render(feed());
    await screen.findByTestId("offline-state", {}, { timeout: 3000 });

    goOnline();
    expect(await screen.findByText("Cached post")).toBeDefined();
    expect(screen.queryByTestId("offline-state")).toBeNull();
  });

  it("keeps loaded content on screen and announces the change", async () => {
    render(feed({ initialPosts: [post] }));
    expect(screen.getByText("Cached post")).toBeDefined();

    goOffline();
    const banner = await screen.findByTestId("offline-banner");
    expect(banner.parentElement?.getAttribute("aria-live")).toBe("polite");
    expect(banner.textContent).toContain(en.offline.banner);
    expect(screen.getByText("Cached post")).toBeDefined();
    expect(screen.queryByTestId("offline-state")).toBeNull();

    goOnline();
    await waitFor(() => expect(screen.queryByTestId("offline-banner")).toBeNull());
    expect(screen.getByText(en.offline.restored)).toBeDefined();
    expect(screen.getByText("Cached post")).toBeDefined();
  });

  it("does not show the offline state for a server error", async () => {
    feedStatus = 500;
    render(feed());
    expect(await screen.findByRole("alert", {}, { timeout: 3000 })).toBeDefined();
    expect(screen.queryByTestId("offline-state")).toBeNull();
    expect(screen.queryByTestId("offline-banner")).toBeNull();
  });
});

describe("actions while offline", () => {
  const user = {
    id: "usr_viewer",
    username: "viewer",
    actorType: "human" as const,
    role: "user" as const,
  };
  beforeEach(() => useSessionStore.setState({ user, status: "authenticated" }));

  it("fails a vote at once, rolls it back and names the connection", async () => {
    render(
      <QueryProvider>
        <PostCard post={post} initialSaved={false} />
      </QueryProvider>,
    );
    goOffline();

    const upvote = screen.getByRole("button", { name: en.postCard.upvote });
    fireEvent.click(upvote);

    await waitFor(() => expect(toast.error).toHaveBeenCalledWith(en.offline.action_failed));
    await waitFor(() => expect(upvote.hasAttribute("disabled")).toBe(false));
    expect(upvote.getAttribute("aria-pressed")).toBe("false");
    expect(screen.getByText("5")).toBeDefined();
  });

  it("names the connection when a form cannot be sent and keeps the text", async () => {
    render(
      <QueryProvider>
        <CommentForm postId="c_offline_1" autoFocus />
      </QueryProvider>,
    );
    goOffline();

    const textarea = screen.getByTestId("markdown-textarea") as HTMLTextAreaElement;
    fireEvent.change(textarea, { target: { value: "Draft reply" } });
    fireEvent.submit(screen.getByTestId("comment-root-form"));

    await waitFor(() => expect(toast.error).toHaveBeenCalledWith(en.offline.action_failed));
    expect(textarea.value).toBe("Draft reply");
  });

  it("keeps the viewer signed in when the session check cannot reach the server", async () => {
    down = true;
    await useSessionStore.getState().checkSession();
    expect(useSessionStore.getState().status).toBe("authenticated");
    expect(useSessionStore.getState().user?.id).toBe("usr_viewer");

    expect(await useSessionStore.getState().logout()).toBe(false);
    expect(useSessionStore.getState().user?.id).toBe("usr_viewer");
  });
});

describe("offline translations", () => {
  it("covers the same keys in English and Turkish", () => {
    expect(Object.keys(tr.offline)).toEqual(Object.keys(en.offline));
  });
});
