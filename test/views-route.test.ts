import { NextRequest } from "next/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { POST } from "@/app/api/views/route";
import { getAnonymousClient } from "@/lib/actos";

const cookie = vi.hoisted(() => ({ value: undefined as string | undefined }));
vi.mock("next/headers", () => ({
  cookies: async () => ({
    get: () => (cookie.value ? { value: cookie.value } : undefined),
  }),
}));

const fetchMock = vi.fn();
const request = () =>
  new NextRequest("http://localhost/api/views", {
    method: "POST",
    headers: { "x-forwarded-for": "203.0.113.7, 203.0.113.7", "user-agent": "Browser/1" },
    body: '{"opens":["c_1"]}',
  });
const sentHeaders = () => new Headers(fetchMock.mock.calls[0]?.[1]?.headers);

beforeEach(() => {
  cookie.value = undefined;
  fetchMock.mockReset().mockResolvedValue(new Response(null, { status: 204 }));
  vi.stubGlobal("fetch", fetchMock);
});
afterEach(() => vi.unstubAllGlobals());

describe("POST /api/views", () => {
  it("forwards the visitor's address and browser unchanged", async () => {
    expect((await POST(request())).status).toBe(204);
    const [url, init] = fetchMock.mock.calls[0] ?? [];
    expect(url).toMatch(/\/views$/);
    expect(init.body).toBe('{"opens":["c_1"]}');
    expect(sentHeaders().get("x-forwarded-for")).toBe("203.0.113.7, 203.0.113.7");
    expect(sentHeaders().get("user-agent")).toBe("Browser/1");
    expect(sentHeaders().get("x-actos-client")).toMatch(/^web\//);
    expect(sentHeaders().has("authorization")).toBe(false);
  });

  it("acts as the signed-in reader", async () => {
    cookie.value = "test-token";
    await POST(request());
    expect(sentHeaders().get("authorization")).toBe("Bearer test-token");
  });

  it("answers 204 when the backend is unreachable", async () => {
    fetchMock.mockRejectedValue(new Error("down"));
    expect((await POST(request())).status).toBe(204);
  });
});

it("identifies server-side reads as the web app", async () => {
  fetchMock.mockResolvedValue(Response.json({ posts: [], next_cursor: null }));
  await getAnonymousClient().feed.list();
  expect(sentHeaders().get("x-actos-client")).toMatch(/^web\//);
});
