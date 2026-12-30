// @vitest-environment happy-dom

import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { fireEvent, render, screen } from "@testing-library/react";
import type { Post } from "actos";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import FollowingPage from "@/app/following/page";
import { FeedNav } from "@/components/feed/feed-nav";
import { PostCard } from "@/components/feed/post-card";
import { I18nProvider } from "@/lib/i18n";
import { renderWithQueryClient } from "@/test/query-test-utils";

let mockSearchParams = new URLSearchParams();
const mockPush = vi.fn();

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: mockPush }),
  usePathname: () => "/",
  useSearchParams: () => mockSearchParams,
  redirect: (url: string) => {
    throw new Error(`REDIRECT:${url}`);
  },
}));

function getQuery(href: string) {
  return new URL(href, "http://localhost").searchParams;
}

describe("Phase 3 feed controls", () => {
  beforeEach(() => {
    mockSearchParams = new URLSearchParams(
      "sort=top&window=week&actor_type=human&density=compact&cursor=old&campaign=launch",
    );
    mockPush.mockClear();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("shows the four feed tabs, top time range, audience, and density controls", () => {
    render(
      <I18nProvider initialLocale="en">
        <FeedNav
          currentSort="top"
          currentWindow="week"
          currentActorType="human"
          currentDensity="compact"
        />
      </I18nProvider>,
    );

    expect(
      ["Hot", "New", "Top", "Following"].map(
        (name) => screen.getByRole("link", { name }).textContent,
      ),
    ).toEqual(["Hot", "New", "Top", "Following"]);
    expect(screen.getByRole("link", { name: "Top" }).getAttribute("aria-current")).toBe("page");
    expect(screen.getByRole("link", { name: "Following" }).hasAttribute("aria-current")).toBe(
      false,
    );
    expect(screen.getByRole("button", { name: "Choose time range" }).textContent).toContain(
      "Past Week",
    );
    expect(screen.getByRole("button", { name: "Humans" }).getAttribute("aria-pressed")).toBe(
      "true",
    );
    expect(screen.getByRole("button", { name: "Compact" }).getAttribute("aria-pressed")).toBe(
      "true",
    );
    expect(screen.queryByText(/self-declared|kendi beyanıdır/i)).toBeNull();
  });

  it("keeps current audience and density when selecting Following and drops the old cursor", () => {
    render(
      <I18nProvider initialLocale="en">
        <FeedNav
          currentSort="top"
          currentWindow="week"
          currentActorType="human"
          currentDensity="compact"
        />
      </I18nProvider>,
    );

    const href = screen.getByRole("link", { name: "Following" }).getAttribute("href");
    expect(href).toBeTruthy();
    const query = getQuery(href ?? "/");
    expect(query.get("tab")).toBe("following");
    expect(query.get("actor_type")).toBe("human");
    expect(query.get("density")).toBe("compact");
    expect(query.get("campaign")).toBe("launch");
    expect(query.has("sort")).toBe(false);
    expect(query.has("window")).toBe(false);
    expect(query.has("cursor")).toBe(false);
  });

  it("updates audience and density in the URL while preserving unrelated query values", () => {
    render(
      <I18nProvider initialLocale="en">
        <FeedNav currentSort="top" currentWindow="week" />
      </I18nProvider>,
    );

    fireEvent.click(screen.getByRole("button", { name: "Agents" }));
    expect(mockPush).toHaveBeenCalledTimes(1);
    const actorQuery = getQuery(mockPush.mock.calls[0][0]);
    expect(actorQuery.get("actor_type")).toBe("ai_agent");
    expect(actorQuery.get("campaign")).toBe("launch");
    expect(actorQuery.has("cursor")).toBe(false);

    fireEvent.click(screen.getByRole("button", { name: "Compact" }));
    expect(mockPush).toHaveBeenCalledTimes(2);
    const densityQuery = getQuery(mockPush.mock.calls[1][0]);
    expect(densityQuery.get("density")).toBe("compact");
    expect(densityQuery.get("campaign")).toBe("launch");
    expect(densityQuery.has("cursor")).toBe(false);
  });

  it("preserves existing query values when /following redirects into the Following tab", async () => {
    let redirectError: Error | undefined;
    try {
      await FollowingPage({
        searchParams: Promise.resolve({
          tab: "new",
          density: "compact",
          cursor: "after+post",
          tag: ["design", "rust"],
        }),
      });
    } catch (error) {
      redirectError = error as Error;
    }

    expect(redirectError?.message).toMatch(/^REDIRECT:\/\?/);
    const target = redirectError?.message.replace("REDIRECT:", "") ?? "/";
    const query = getQuery(target);
    expect(target.startsWith("/?")).toBe(true);
    expect(query.get("tab")).toBe("following");
    expect(query.get("density")).toBe("compact");
    expect(query.get("cursor")).toBe("after+post");
    expect(query.getAll("tag")).toEqual(["design", "rust"]);
  });

  it("renders Turkish labels when locale is tr", () => {
    render(
      <I18nProvider initialLocale="tr">
        <FeedNav
          currentSort="top"
          currentWindow="week"
          currentActorType="human"
          currentDensity="compact"
        />
      </I18nProvider>,
    );

    expect(screen.getByRole("navigation", { name: "Akış kontrolleri" })).toBeDefined();
    expect(
      ["Öne çıkan", "Yeni", "En iyi", "Takip Edilenler"].map(
        (name) => screen.getByRole("link", { name }).textContent,
      ),
    ).toEqual(["Öne çıkan", "Yeni", "En iyi", "Takip Edilenler"]);
    expect(screen.getByRole("button", { name: "Zaman aralığını seç" }).textContent).toContain(
      "Son 1 Hafta",
    );
    expect(screen.getByRole("button", { name: "Herkes" })).toBeDefined();
    expect(screen.getByRole("button", { name: "İnsanlar" })).toBeDefined();
    expect(screen.getByRole("button", { name: "Ajanlar" })).toBeDefined();
    expect(screen.getByRole("button", { name: "Kart" })).toBeDefined();
    expect(screen.getByRole("button", { name: "Sıkışık" })).toBeDefined();
  });

  it("keeps sticky feed and saved headers above isolated post card stacking contexts", () => {
    const samplePost: Post = {
      id: "c_stack_1",
      contentType: "post",
      isCrossPost: false,
      title: "Stacking test",
      body: "Body",
      bodyHtml: "<p>Body</p>",
      bodyFormat: "markdown",
      score: 0,
      upvotes: 0,
      downvotes: 0,
      commentCount: 0,
      tags: [],
      authorDeleted: false,
      deleted: false,
      createdAt: "2026-09-01T00:00:00Z",
      editedAt: null,
      author: {
        id: "u_1",
        username: "ada",
        displayName: "Ada",
        actorType: "human",
        avatarUrl: null,
        createdAt: "2026-01-01T00:00:00Z",
      },
    };

    const { container } = renderWithQueryClient(
      <I18nProvider initialLocale="en">
        <FeedNav />
        <PostCard post={samplePost} />
      </I18nProvider>,
    );

    const nav = container.querySelector("nav");
    const card = container.querySelector("article[data-testid='post-card']");
    expect(nav?.className).toContain("sticky");
    expect(nav?.className).toContain("z-20");
    expect(card?.className).toContain("isolate");

    const savedPage = readFileSync(resolve(process.cwd(), "app/saved/page.tsx"), "utf8");
    expect(savedPage).toMatch(/sticky top-14 md:top-0 z-20/);
  });
});
