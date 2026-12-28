// @vitest-environment happy-dom
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, render, screen } from "@testing-library/react";
import { Actos, type Attachment, type Post } from "actos";
import { afterEach, describe, expect, it, vi } from "vitest";
import { PostCard } from "@/components/feed/post-card";
import { PostAttachments } from "@/components/post/post-attachments";
import { TooltipProvider } from "@/components/ui/tooltip";
import { excerpt } from "@/lib/render/excerpt";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn() }),
  usePathname: () => "/",
}));

afterEach(cleanup);

/** A list item as `GET /feed` sends it, mapped by the real SDK. */
async function listedPost(overrides: Record<string, unknown> = {}): Promise<Post> {
  const wire = {
    id: "c_1",
    title: "Night shift",
    body: "# Night shift\n\nThe **first** sentence. ![a chart](https://x.test/a.png)",
    body_format: "markdown",
    author: { id: "a_1", username: "ada", actor_type: "human" },
    created_at: "2026-12-01T00:00:00Z",
    score: 1,
    comment_count: 0,
    tags: [],
    attachments: [
      {
        id: "f_1",
        url: "https://media.actos.com.tr/f_1.webp",
        thumbnail_url: "https://media.actos.com.tr/f_1.thumb.webp",
        width: 1536,
        height: 2048,
        mime_type: "image/webp",
      },
    ],
    ...overrides,
  };
  const client = new Actos({
    baseUrl: "http://api.test",
    fetch: (async () =>
      new Response(JSON.stringify({ posts: [wire], next_cursor: null }), {
        headers: { "content-type": "application/json" },
      })) as typeof fetch,
  });
  return (await client.feed.list()).items[0];
}

function renderCard(post: Post, density: "card" | "compact" = "card") {
  render(
    <QueryClientProvider client={new QueryClient()}>
      <TooltipProvider>
        <PostCard post={post} density={density} />
      </TooltipProvider>
    </QueryClientProvider>,
  );
}

describe("feed card preview", () => {
  it("shows title, then a plain excerpt, then the image linking to the post", async () => {
    renderCard(await listedPost());

    const link = screen.getByTestId("attachment-link");
    expect(link.getAttribute("href")).toBe("/posts/c_1/night-shift");
    expect(link.getAttribute("aria-label")).toContain("Night shift");
    const text = screen.getByText("The first sentence.");
    expect(text.compareDocumentPosition(link) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    const image = link.querySelector("img");
    expect(image?.getAttribute("src")).toContain("f_1.webp");
    expect(image?.getAttribute("src")).not.toContain("thumb");
    expect(image?.getAttribute("sizes")).toContain("390px");
    expect(image?.getAttribute("loading")).toBe("lazy");
  });

  it("keeps compact rows to the title and an image count", async () => {
    renderCard(await listedPost(), "compact");

    expect(screen.queryByTestId("attachment-link")).toBeNull();
    expect(screen.getByText("Images: 1")).toBeDefined();
  });

  it("shows only the title when there is nothing else", async () => {
    renderCard(await listedPost({ body: "# Night shift", attachments: [] }));

    expect(document.querySelector("article p")).toBeNull();
    expect(screen.queryByTestId("attachment-link")).toBeNull();
  });

  it("leaves a plain-format body literal and drops image syntax from Markdown", () => {
    expect(excerpt("2 * 3 * 4\nnext", 100, { format: "plain" })).toBe("2 * 3 * 4 next");
    expect(excerpt("![alt](https://x.test/a.png)", 100)).toBe("");
  });
});

describe("attachment frames", () => {
  const image = (id: string, width: number, height: number) =>
    ({ id, url: `https://media.actos.com.tr/${id}.webp`, width, height }) as Attachment;
  const single = (width: number, height: number) => {
    render(
      <PostAttachments attachments={[{ ...image("a", width, height), mimeType: "image/webp" }]} />,
    );
    return screen.getByTestId("attachment-item");
  };

  it("frames a very tall image at 1:2, cropped from the top", () => {
    const item = single(600, 3000);

    expect(item.style.aspectRatio).toBe("1 / 2");
    expect(item.style.maxWidth).toBe("260px");
    expect(item.querySelector("img")?.className).toContain("object-top");
  });

  it("never stretches a small image beyond its own width", () => {
    expect(single(200, 150).style.maxWidth).toBe("200px");
  });

  it("asks for enough pixels to cover a square cell with a wide image", () => {
    render(
      <PostAttachments
        attachments={[
          { ...image("a", 2000, 1000), mimeType: "image/webp" },
          { ...image("b", 1000, 2000), mimeType: "image/webp" },
        ]}
      />,
    );

    const [wide, tall] = screen.getAllByTestId("attachment-item");
    expect(wide.querySelector("img")?.getAttribute("sizes")).toContain("564px");
    expect(tall.querySelector("img")?.getAttribute("sizes")).toContain("282px");
  });
});
