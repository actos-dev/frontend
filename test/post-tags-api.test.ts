import { NextRequest } from "next/server";
import { describe, expect, it, vi } from "vitest";
import { PATCH } from "@/app/api/posts/[id]/route";

const { update } = vi.hoisted(() => ({ update: vi.fn() }));

vi.mock("@/lib/actos", () => ({
  getServerClient: async () => ({ posts: { update } }),
}));

describe("PATCH /api/posts/[id] tags", () => {
  const patch = (body: object) =>
    PATCH(
      new NextRequest("http://localhost/api/posts/c_post", {
        method: "PATCH",
        body: JSON.stringify(body),
      }),
      { params: Promise.resolve({ id: "c_post" }) },
    );

  it("forwards an explicit empty array to clear tags", async () => {
    update.mockResolvedValueOnce({ id: "c_post", tags: [], attachments: [{ id: "f_picture" }] });
    const response = await patch({ tags: [] });

    expect(update).toHaveBeenLastCalledWith("c_post", expect.objectContaining({ tags: [] }));
    expect(await response.json()).toEqual({
      ok: true,
      data: { id: "c_post", tags: [], attachments: [{ id: "f_picture" }] },
    });
  });

  it("omits tags when the caller leaves them alone", async () => {
    update.mockResolvedValueOnce({ id: "c_post" });
    const response = await patch({ title: "An updated post" });

    expect(response.status).toBe(200);
    expect(update.mock.lastCall?.[1]).not.toHaveProperty("tags");
  });
});
