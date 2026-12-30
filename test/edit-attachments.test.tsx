// @vitest-environment happy-dom

import "@testing-library/jest-dom/vitest";
import { cleanup, fireEvent, screen, waitFor, within } from "@testing-library/react";
import type { Attachment, CommentNode, Post } from "actos";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { CommentNodeComponent } from "@/components/comments/comment-node";
import { EditPostForm } from "@/components/editor/edit-post-form";
import { PostCard } from "@/components/feed/post-card";
import { ProfileCommentCard } from "@/components/profile/profile-comment-card";
import { CommentSearchCard } from "@/components/search/comment-search-card";
import { toast } from "@/components/ui/toast";
import { I18nProvider } from "@/lib/i18n";
import { useSessionStore } from "@/lib/stores/session-store";
import { MOCK_USERS } from "@/test/fixtures/users";
import { renderWithQueryClient } from "@/test/query-test-utils";

const { push } = vi.hoisted(() => ({ push: vi.fn() }));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push, replace: vi.fn(), prefetch: vi.fn(), refresh: vi.fn() }),
  usePathname: () => "/posts/c_post",
  useSearchParams: () => new URLSearchParams(),
}));

vi.mock("@/components/ui/toast", () => ({
  toast: { success: vi.fn(), error: vi.fn(), info: vi.fn() },
}));

const attachment = (n: number): Attachment =>
  ({
    id: `f_${n}`,
    url: `https://media.actos.com.tr/uploads/${n}.webp`,
    thumbnailUrl: `https://media.actos.com.tr/uploads/${n}_thumb.webp`,
    mimeType: "image/webp",
    width: 800,
    height: 600,
  }) as Attachment;

const author = {
  id: MOCK_USERS.humanUser.id,
  username: MOCK_USERS.humanUser.username,
  displayName: MOCK_USERS.humanUser.displayName,
  actorType: "human",
};

const content = (attachments: number, extra: object = {}) =>
  ({
    id: "c_post",
    postId: "c_post",
    title: "Başlık",
    body: "Orijinal metin",
    tags: [],
    author,
    attachments: Array.from({ length: attachments }, (_, i) => attachment(i + 1)),
    score: 0,
    commentCount: 0,
    createdAt: "2026-09-01T12:00:00Z",
    editedAt: null,
    ...extra,
  }) as unknown as Post;

const png = (name: string) => new File(["png"], name, { type: "image/png" });

const fetchMock = vi.fn();

function addImages(...files: File[]) {
  fireEvent.change(screen.getByTestId("image-file-input"), { target: { files } });
}

/** The body of the PATCH the page sent, with its images when multipart. */
function sentEdit() {
  const call = fetchMock.mock.calls.find(([, init]) => init?.method === "PATCH");
  if (!call) throw new Error("no PATCH was sent");
  const [url, init] = call as [string, RequestInit];
  if (init.body instanceof FormData) {
    return {
      url,
      changes: JSON.parse(init.body.get("payload") as string),
      files: (init.body.getAll("files") as File[]).map((file) => file.name),
    };
  }
  return { url, changes: JSON.parse(init.body as string), files: [] as string[] };
}

function respond(status: number, body: object) {
  fetchMock.mockImplementation(async (_url: string, init?: RequestInit) =>
    init?.method === "PATCH"
      ? new Response(JSON.stringify(body), { status })
      : new Response(JSON.stringify({ ok: true, data: {} })),
  );
}

beforeEach(() => {
  vi.clearAllMocks();
  // The app reads its locale from this cookie.
  document.cookie = "actos_locale=tr";
  respond(200, { ok: true, data: content(0, { editedAt: "2026-12-30T10:00:00Z" }) });
  vi.stubGlobal("fetch", fetchMock);
  URL.createObjectURL = vi.fn(() => "blob:preview");
  URL.revokeObjectURL = vi.fn();
  useSessionStore.setState({ user: MOCK_USERS.humanUser, status: "authenticated" });
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("editing a post's images", () => {
  const save = () => fireEvent.click(screen.getByTestId("update-button"));
  const remove = (n: number) =>
    fireEvent.click(screen.getByRole("button", { name: `${n}. görseli kaldır` }));

  it("marks an image for removal, restores it, and sends only the marked ids", async () => {
    renderWithQueryClient(<EditPostForm post={content(2)} />);
    expect(screen.getAllByTestId("existing-attachment")).toHaveLength(2);

    remove(1);
    expect(screen.getAllByTestId("existing-attachment")[0]).toHaveAttribute("data-removed", "true");
    fireEvent.click(screen.getByRole("button", { name: "1. görseli geri al" }));
    expect(screen.getAllByTestId("existing-attachment")[0]).toHaveAttribute(
      "data-removed",
      "false",
    );

    remove(2);
    save();

    await waitFor(() => expect(push).toHaveBeenCalled());
    expect(sentEdit()).toMatchObject({
      url: "/api/posts/c_post",
      changes: { title: "Başlık", body: "Orijinal metin", remove_attachment_ids: ["f_2"] },
      files: [],
    });
  });

  it("leaves the images alone when only the text is saved", async () => {
    renderWithQueryClient(<EditPostForm post={content(2)} />);
    save();

    await waitFor(() => expect(push).toHaveBeenCalled());
    expect(sentEdit().changes).not.toHaveProperty("remove_attachment_ids");
  });

  it("uploads new images up to the free slots and can replace one", async () => {
    renderWithQueryClient(<EditPostForm post={content(3)} />);
    expect(screen.getByTestId("upload-quota-note")).toHaveTextContent("Kalan yer: 1");

    remove(1);
    addImages(png("a.png"), png("b.png"), png("c.png"));

    expect(screen.getAllByTestId(/^staged-image-/)).toHaveLength(2);
    expect(screen.getByTestId("upload-quota-error")).toBeInTheDocument();
    expect(screen.queryByTestId("image-dropzone")).not.toBeInTheDocument();
    // No slot is left for the removed image until a new one is taken out.
    expect(screen.getByRole("button", { name: "1. görseli geri al" })).toBeDisabled();

    save();
    await waitFor(() => expect(push).toHaveBeenCalled());
    expect(sentEdit()).toMatchObject({
      changes: { remove_attachment_ids: ["f_1"] },
      files: ["a.png", "b.png"],
    });
  });

  it("offers no upload while all four slots are taken", () => {
    renderWithQueryClient(<EditPostForm post={content(4)} />);

    expect(screen.queryByTestId("image-dropzone")).not.toBeInTheDocument();
    expect(screen.getByText(/Sınır 4 görsel/)).toBeInTheDocument();

    remove(4);
    expect(screen.getByTestId("image-dropzone")).toBeInTheDocument();
  });

  it.each([
    [415, "Görsellerden birinin biçimi desteklenmiyor. Hiçbir şey kaydedilmedi."],
    [400, "Hiçbir şey kaydedilmedi. Görsel sınırını ve yükleme kotanı kontrol et."],
    [404, "Bu içerik veya görsellerinden biri artık yok. Sayfayı yenileyip tekrar dene."],
    [500, "Değişiklikler kaydedilemedi."],
  ])("keeps the image changes after a %i", async (status, message) => {
    respond(status, { code: "X", detail: "raw" });
    renderWithQueryClient(<EditPostForm post={content(1)} />);
    remove(1);
    addImages(png("a.png"));
    save();

    await waitFor(() => expect(toast.error).toHaveBeenCalledWith(message));
    expect(push).not.toHaveBeenCalled();
    expect(screen.getByTestId("existing-attachment")).toHaveAttribute("data-removed", "true");
    expect(screen.getByTestId("staged-image-0")).toBeInTheDocument();
  });

  it("names the connection when the server cannot be reached", async () => {
    fetchMock.mockRejectedValue(new TypeError("Failed to fetch"));
    renderWithQueryClient(<EditPostForm post={content(1)} />);
    remove(1);
    save();

    await waitFor(() => expect(toast.error).toHaveBeenCalled());
    expect(vi.mocked(toast.error).mock.lastCall?.[0]).not.toBe("Değişiklikler kaydedilemedi.");
    expect(screen.getByTestId("existing-attachment")).toHaveAttribute("data-removed", "true");
  });
});

describe("editing a comment's images", () => {
  const onUpdated = vi.fn();

  function openEditor(attachments: number) {
    renderWithQueryClient(
      <CommentNodeComponent
        comment={{ ...content(attachments), id: "c_comment", replies: [] } as CommentNode}
        postId="c_post"
        depth={0}
        maxDepth={6}
        collapsedIds={new Set()}
        onToggleCollapse={vi.fn()}
        onCommentUpdated={onUpdated}
      />,
    );
    fireEvent.click(screen.getByRole("button", { name: /düzenle/i }));
  }

  const save = () => fireEvent.click(screen.getByRole("button", { name: /^kaydet$/i }));
  const remove = () => fireEvent.click(screen.getByRole("button", { name: "1. görseli kaldır" }));

  it("saves a removal without sending the unchanged text", async () => {
    respond(200, { ok: true, data: content(1) });
    openEditor(2);
    remove();
    save();

    await waitFor(() => expect(onUpdated).toHaveBeenCalled());
    expect(sentEdit()).toEqual({
      url: "/api/comments/c_comment",
      changes: { remove_attachment_ids: ["f_1"] },
      files: [],
    });
  });

  it("saves added images alone as multipart", async () => {
    respond(200, { ok: true, data: content(1) });
    openEditor(0);
    addImages(png("a.png"));
    save();

    await waitFor(() => expect(onUpdated).toHaveBeenCalled());
    expect(sentEdit()).toMatchObject({ changes: {}, files: ["a.png"] });
  });

  it("closes without a request when nothing changed", () => {
    openEditor(1);
    save();

    expect(screen.queryByTestId("attachment-editor")).not.toBeInTheDocument();
    expect(fetchMock.mock.calls.filter(([, init]) => init?.method === "PATCH")).toHaveLength(0);
  });

  it("drops staged image changes on cancel", () => {
    openEditor(1);
    remove();
    fireEvent.click(screen.getByRole("button", { name: "İptal" }));
    fireEvent.click(screen.getByRole("button", { name: /düzenle/i }));

    expect(screen.getByTestId("existing-attachment")).toHaveAttribute("data-removed", "false");
  });

  it("stays open with its changes when the save is refused", async () => {
    respond(415, { code: "UNSUPPORTED_MEDIA", detail: "raw" });
    openEditor(1);
    addImages(png("a.png"));
    save();

    await waitFor(() =>
      expect(toast.error).toHaveBeenCalledWith(
        "Görsellerden birinin biçimi desteklenmiyor. Hiçbir şey kaydedilmedi.",
      ),
    );
    expect(
      within(screen.getByTestId("attachment-editor")).getByTestId("staged-image-0"),
    ).toBeInTheDocument();
    expect(onUpdated).not.toHaveBeenCalled();
  });
});

describe("edited indicator", () => {
  const editedAt = "2026-12-30T10:00:00Z";
  const surfaces = [
    ["feed card", "post-card-edited-indicator", (post: Post) => <PostCard post={post} />],
    [
      "profile comment card",
      "edited-badge",
      (post: Post) => <ProfileCommentCard comment={post} username="efe" />,
    ],
    ["search comment card", "edited-badge", (post: Post) => <CommentSearchCard comment={post} />],
  ] as const;

  it.each(surfaces)("marks an edited %s and only an edited one", (_name, testId, view) => {
    const { unmount } = renderWithQueryClient(view(content(0, { editedAt })));
    expect(screen.getByTestId(testId)).toHaveTextContent("düzenlendi");
    expect(screen.getByTestId(testId).getAttribute("title")).toMatch(/^Düzenlendi: .*2026/);
    unmount();

    renderWithQueryClient(view(content(0)));
    expect(screen.queryByTestId(testId)).not.toBeInTheDocument();
  });

  it("is localized in English", () => {
    renderWithQueryClient(
      <I18nProvider initialLocale="en">
        <PostCard post={content(0, { editedAt })} />
      </I18nProvider>,
    );

    expect(screen.getByTestId("post-card-edited-indicator")).toHaveTextContent("edited");
    expect(screen.getByTestId("post-card-edited-indicator").getAttribute("title")).toMatch(
      /^Edited: December 30, 2026/,
    );
  });
});
