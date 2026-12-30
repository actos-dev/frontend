// @vitest-environment happy-dom
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { NextRequest } from "next/server";
import { afterEach, describe, expect, it, vi } from "vitest";
import { POST } from "@/app/api/posts/route";
import { MobileComposeSheet } from "@/components/editor/mobile-compose-sheet";
import { useEditorDraftStore } from "@/lib/stores/editor-draft";

const { create, error } = vi.hoisted(() => ({ create: vi.fn(), error: vi.fn() }));
vi.mock("@/lib/actos", () => ({ getServerClient: async () => ({ posts: { create } }) }));
vi.mock("@/components/ui/toast", () => ({ toast: { error, success: vi.fn(), info: vi.fn() } }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn() }) }));

afterEach(cleanup);

const publish = (tags: string) => {
  const form = new FormData();
  form.set("title", "t");
  form.set("body", "b");
  form.set("tags", tags);
  return POST(new NextRequest("http://localhost/api/posts", { method: "POST", body: form }));
};

describe("publishing rules stay the backend's", () => {
  it("forwards every tag instead of dropping those past five", async () => {
    create.mockResolvedValueOnce({ id: "c_1", title: "t" });
    const tags = Array.from({ length: 8 }, (_, i) => `t${i}`);
    await publish(JSON.stringify(tags));

    expect(create.mock.lastCall?.[0].tags).toEqual(tags);
  });

  it("refuses unreadable tags rather than publishing without them", async () => {
    create.mockClear();
    const response = await publish("not json");

    expect(response.status).toBe(400);
    expect(create).not.toHaveBeenCalled();
  });

  it("shows the server's 403 reason in the mobile compose sheet", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue({
        ok: false,
        status: 403,
        json: async () => ({ detail: "You are banned from this community" }),
      }),
    );
    useEditorDraftStore.getState().setTitle("t");
    useEditorDraftStore.getState().setBody("b");
    render(<MobileComposeSheet />);
    fireEvent.click(screen.getByTestId("mobile-compose-trigger"));
    fireEvent.submit(await screen.findByTestId("mobile-compose-form"));

    await waitFor(() => expect(error).toHaveBeenCalledWith("You are banned from this community"));
    vi.unstubAllGlobals();
  });

  it("marks invalid draft tags on open and blocks publish without stripping them", async () => {
    error.mockClear();
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);
    useEditorDraftStore.getState().setTitle("Draft title");
    useEditorDraftStore.getState().setBody("Draft body");
    useEditorDraftStore.getState().setTags(["valid-tag", "snake_case"]);

    render(<MobileComposeSheet />);
    fireEvent.click(screen.getByTestId("mobile-compose-trigger"));

    const invalidBadge = await screen.findByTestId("tag-badge-snake_case");
    expect(invalidBadge.getAttribute("data-invalid")).toBe("true");
    expect(screen.getByTestId("tag-badge-valid-tag").getAttribute("data-invalid")).toBeNull();
    expect(screen.getByRole("alert").textContent).toContain("snake_case");

    fireEvent.submit(screen.getByTestId("mobile-compose-form"));

    await waitFor(() => expect(error).toHaveBeenCalledWith(expect.stringContaining("snake_case")));
    expect(fetchMock).not.toHaveBeenCalled();
    expect(useEditorDraftStore.getState().tags).toEqual(["valid-tag", "snake_case"]);
    useEditorDraftStore.getState().clearDraft();
    vi.unstubAllGlobals();
  });
});
