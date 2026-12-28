// @vitest-environment happy-dom
import { render, screen } from "@testing-library/react";
import type { Attachment } from "actos";
import { describe, expect, it } from "vitest";
import { PostAttachments } from "@/components/post/post-attachments";

function attachment(id: string, width: number | null, height: number | null): Attachment {
  return {
    id,
    url: `https://media.actos.com.tr/${id}.webp`,
    thumbnailUrl: `https://media.actos.com.tr/${id}.thumb.webp`,
    byteSize: 1000,
    checksumSha256: "0",
    createdAt: "2026-09-01T12:00:00Z",
    mimeType: "image/webp",
    width,
    height,
  };
}

describe("attachment display", () => {
  it("keeps a lone portrait image uncropped, using the server's dimensions", () => {
    render(<PostAttachments attachments={[attachment("a", 1536, 2048)]} />);

    const item = screen.getByTestId("attachment-item");
    expect(item.style.aspectRatio).toBe("1536 / 2048");
    expect(item.style.maxWidth).toBe("390px");
    expect(item.className).not.toContain("aspect-video");
  });

  it("falls back to the 16:9 frame when the server sends no dimensions", () => {
    render(<PostAttachments attachments={[attachment("a", null, null)]} />);

    expect(screen.getByTestId("attachment-item").className).toContain("aspect-video");
  });

  it("does not upscale the 320px thumbnail on the post page or in comments", () => {
    render(
      <PostAttachments attachments={[attachment("a", 1536, 2048), attachment("b", 2048, 1536)]} />,
    );

    for (const image of document.querySelectorAll("img")) {
      expect(image.getAttribute("src")).not.toContain(".thumb.");
    }
  });
});
