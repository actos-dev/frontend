// @vitest-environment node

import { Actos } from "actos";
import { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { PATCH as patchComment } from "@/app/api/comments/[id]/route";
import { PATCH as patchPost } from "@/app/api/posts/[id]/route";

// A real SDK client over a fake `fetch`, so the tests see the wire format the
// backend receives.
const { backend } = vi.hoisted(() => ({ backend: vi.fn() }));

vi.mock("@/lib/actos", () => ({
  getServerClient: async () =>
    new Actos({ apiKey: "test-key", baseUrl: "http://backend.test", fetch: backend }),
}));

const updated = {
  id: "c_1",
  body: "Yeni **metin**",
  body_format: "markdown",
  edited_at: "2026-12-30T10:00:00Z",
  attachments: [],
};

function reply(status: number, body: object) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": status < 400 ? "application/json" : "application/problem+json" },
  });
}

const png = (name: string) => new File(["png-bytes"], name, { type: "image/png" });

function multipart(payload: string | null, files: Array<File | string> = []) {
  const form = new FormData();
  if (payload !== null) form.set("payload", payload);
  for (const file of files) form.append("files", file);
  return form;
}

const routes = [
  ["posts", patchPost],
  ["comments", patchComment],
] as const;

function call(route: typeof patchPost, resource: string, body: object | FormData) {
  return route(
    new NextRequest(`http://localhost/api/${resource}/c_1`, {
      method: "PATCH",
      body: body instanceof FormData ? body : JSON.stringify(body),
    }),
    { params: Promise.resolve({ id: "c_1" }) },
  );
}

/** What the backend was sent. */
function sent() {
  const [url, init] = backend.mock.lastCall as [string, RequestInit];
  return { url: String(url), init };
}

beforeEach(() => {
  backend.mockReset();
  backend.mockImplementation(async () => reply(200, updated));
});

describe.each(routes)("PATCH /api/%s/[id] attachments", (resource, route) => {
  it("forwards a removal as plain JSON", async () => {
    const response = await call(route, resource, { remove_attachment_ids: ["f_1", "f_2"] });

    expect(response.status).toBe(200);
    expect(sent().url).toBe(`http://backend.test/${resource}/c_1`);
    expect(sent().init.method).toBe("PATCH");
    expect(JSON.parse(sent().init.body as string)).toEqual({
      remove_attachment_ids: ["f_1", "f_2"],
    });
    const json = await response.json();
    expect(json.data.editedAt).toBe(updated.edited_at);
    expect(json.data.attachments).toEqual([]);
  });

  it("forwards new images as a payload part and files parts", async () => {
    const response = await call(
      route,
      resource,
      multipart(JSON.stringify({ body: "Yeni metin", remove_attachment_ids: ["f_1"] }), [
        png("a.png"),
        png("b.png"),
      ]),
    );

    expect(response.status).toBe(200);
    const form = sent().init.body as FormData;
    expect(form).toBeInstanceOf(FormData);
    expect(JSON.parse(form.get("payload") as string)).toEqual({
      body: "Yeni metin",
      remove_attachment_ids: ["f_1"],
    });
    expect((form.getAll("files") as File[]).map((file) => file.name)).toEqual(["a.png", "b.png"]);
    // The boundary is added by fetch itself.
    expect(new Headers(sent().init.headers).has("content-type")).toBe(false);
    expect((await response.json()).data.editedAt).toBe(updated.edited_at);
  });

  it("sends an empty payload when images are only added", async () => {
    await call(route, resource, multipart("{}", [png("a.png")]));

    expect(JSON.parse((sent().init.body as FormData).get("payload") as string)).toEqual({});
  });

  it.each([
    ["an edit that changes nothing", {}],
    ["an empty removal list alone", { remove_attachment_ids: [] }],
    ["ids that are not an array", { remove_attachment_ids: "f_1" }],
    ["ids that are not strings", { remove_attachment_ids: [1] }],
    ["a missing payload part", multipart(null, [png("a.png")])],
    ["a payload that is not JSON", multipart("{", [png("a.png")])],
    ["a files part that is not a file", multipart("{}", ["text"])],
    ["more than four images", multipart("{}", ["1", "2", "3", "4", "5"].map(png))],
  ])("rejects %s without calling the backend", async (_label, body) => {
    const response = await call(route, resource, body);

    expect(response.status).toBe(400);
    expect(backend).not.toHaveBeenCalled();
  });

  it.each([
    [403, "BANNED"],
    [404, "NOT_FOUND"],
    [415, "UNSUPPORTED_MEDIA"],
  ])("keeps the backend's %i", async (status, code) => {
    backend.mockImplementation(async () => reply(status, { status, code, detail: "no" }));

    const response = await call(route, resource, multipart("{}", [png("a.png")]));

    expect(response.status).toBe(status);
    expect((await response.json()).code).toBe(code);
  });
});

describe("PATCH /api/comments/[id] body", () => {
  it("renders the returned body", async () => {
    const response = await call(patchComment, "comments", { body: "  Yeni **metin**  " });

    expect(JSON.parse(sent().init.body as string)).toEqual({ body: "Yeni **metin**" });
    expect((await response.json()).data.bodyHtml).toContain("<strong>metin</strong>");
  });

  it("refuses a blank body even with image changes", async () => {
    const response = await call(patchComment, "comments", {
      body: "  ",
      remove_attachment_ids: ["f_1"],
    });

    expect(response.status).toBe(400);
    expect(backend).not.toHaveBeenCalled();
  });
});
