import { cookies, headers } from "next/headers";
import { NextRequest } from "next/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  DELETE as deleteBanner,
  POST as postBanner,
} from "@/app/api/communities/[name]/banner/route";
import { GET as getIcon, POST as postIcon } from "@/app/api/communities/[name]/icon/route";
import { PATCH } from "@/app/api/communities/[name]/route";
import { POST as createCommunity } from "@/app/api/communities/route";
import * as actosLib from "@/lib/actos";
import { MAX_UPLOAD_BYTES } from "@/lib/backend-limits";
import { communityImageSrc } from "@/lib/communities/profile";
import { apiErrorResponse } from "@/lib/errors";
import { clampView, cropRect, outputSize } from "@/lib/images/crop";

vi.mock("next/headers", () => ({ cookies: vi.fn(), headers: vi.fn() }));

const originalFetch = global.fetch;
const params = (name = "rust") => ({ params: Promise.resolve({ name }) });

function session(token?: string) {
  vi.mocked(cookies).mockResolvedValue({
    get: () => (token ? { value: token } : undefined),
  } as never);
  vi.mocked(headers).mockResolvedValue(
    new Headers({ "x-forwarded-for": "203.0.113.7", "user-agent": "Visitor" }) as never,
  );
}

function upstream(body: BodyInit | null, status: number, init: Record<string, string>) {
  global.fetch = vi.fn().mockResolvedValue(new Response(body, { status, headers: init }));
}

const imageRequest = (query = "?v=key.webp", init: Record<string, string> = {}) =>
  new NextRequest(`http://localhost/api/communities/rust/icon${query}`, { headers: init });

const sent = () => {
  const [url, init] = vi.mocked(global.fetch).mock.calls[0] as [string, RequestInit];
  return { url, headers: new Headers(init.headers), init };
};

beforeEach(() => {
  vi.clearAllMocks();
  session();
});

afterEach(() => {
  global.fetch = originalFetch;
  vi.restoreAllMocks();
});

describe("community image proxy", () => {
  it("forwards the session and never caches a private image", async () => {
    session("actos_member");
    upstream("webp", 200, { "content-type": "image/webp", "cache-control": "private, no-store" });

    const res = await getIcon(imageRequest(), params());

    expect(res.status).toBe(200);
    expect(res.headers.get("cache-control")).toBe("private, no-store");
    expect(res.headers.get("content-type")).toBe("image/webp");
    expect(await res.text()).toBe("webp");
    expect(sent().url).toMatch(/\/communities\/rust\/icon\?v=key\.webp$/);
    expect(sent().headers.get("authorization")).toBe("Bearer actos_member");
    expect(sent().headers.get("x-forwarded-for")).toBe("203.0.113.7");
    expect(sent().init.cache).toBe("no-store");
  });

  it("keeps the API's public caching and validator for a public image", async () => {
    const cacheControl = "public, max-age=86400, immutable, must-revalidate";
    upstream(null, 304, { etag: '"key.webp"', "cache-control": cacheControl });

    const res = await getIcon(
      imageRequest("?v=key.webp", { "if-none-match": '"key.webp"' }),
      params(),
    );

    expect(res.status).toBe(304);
    expect(res.headers.get("cache-control")).toBe(cacheControl);
    expect(res.headers.get("etag")).toBe('"key.webp"');
    expect(sent().headers.get("if-none-match")).toBe('"key.webp"');
    expect(sent().headers.get("authorization")).toBeNull();
  });

  it("passes a refusal on without a body or caching", async () => {
    upstream('{"detail":"secret"}', 404, { "content-type": "application/problem+json" });
    const res = await getIcon(imageRequest(), params());
    expect(res.status).toBe(404);
    expect(res.headers.get("cache-control")).toBe("private, no-store");
    expect(await res.text()).toBe("");
  });

  it("refuses a response that is not an image", async () => {
    upstream("<html>", 200, { "content-type": "text/html" });
    expect((await getIcon(imageRequest(), params())).status).toBe(502);
  });

  it("never builds an upstream path from an unsafe name", async () => {
    global.fetch = vi.fn();
    for (const name of ["..", "a/b", ""]) {
      expect((await getIcon(imageRequest(), params(name))).status).toBe(404);
    }
    expect(global.fetch).not.toHaveBeenCalled();
  });
});

describe("community image writes", () => {
  const request = vi.fn();
  beforeEach(() => {
    vi.spyOn(actosLib, "getServerClient").mockResolvedValue({ request } as never);
  });

  const upload = (file: Blob | null) => {
    const form = new FormData();
    if (file) form.append("file", file, "x.webp");
    return new NextRequest("http://localhost/api/communities/rust/icon", {
      method: "POST",
      body: form,
    });
  };

  it("uploads the file and returns the new URL", async () => {
    request.mockResolvedValue({ icon_url: "/communities/rust/icon?v=n" });
    const res = await postIcon(upload(new Blob(["x"], { type: "image/webp" })), params());
    expect(res.status).toBe(201);
    expect(await res.json()).toEqual({ ok: true, url: "/communities/rust/icon?v=n" });
    expect(request).toHaveBeenCalledWith("POST", "/communities/rust/icon", {
      body: expect.any(FormData),
    });
  });

  it("rejects a missing or oversized file before calling the API", async () => {
    expect((await postIcon(upload(null), params())).status).toBe(400);
    const big = new Blob([new Uint8Array(MAX_UPLOAD_BYTES + 1)], { type: "image/webp" });
    expect((await postBanner(upload(big), params())).status).toBe(413);
    expect(request).not.toHaveBeenCalled();
  });

  it("keeps the API's status on failure and deletes", async () => {
    request.mockRejectedValueOnce({ status: 403, code: "FORBIDDEN" });
    const failed = await postBanner(upload(new Blob(["x"])), params());
    expect(failed.status).toBe(403);
    const res = await deleteBanner(new NextRequest("http://localhost/x"), params());
    expect(res.status).toBe(200);
    expect(request).toHaveBeenLastCalledWith("DELETE", "/communities/rust/banner");
  });
});

describe("rules and name errors through the BFF", () => {
  const update = vi.fn();
  const create = vi.fn();
  beforeEach(() => {
    vi.spyOn(actosLib, "getServerClient").mockResolvedValue({
      communities: { update, create },
    } as never);
  });

  const patch = (body: unknown) =>
    PATCH(
      new NextRequest("http://localhost/api/communities/rust", {
        method: "PATCH",
        body: JSON.stringify(body),
      }),
      params(),
    );

  it("replaces, clears, or keeps rules", async () => {
    update.mockResolvedValue({});
    await patch({ rules: [{ title: "  Be kind ", description: "  " }] });
    expect(update).toHaveBeenLastCalledWith("rust", {
      rules: [{ title: "Be kind", description: null }],
    });
    await patch({ rules: [] });
    expect(update).toHaveBeenLastCalledWith("rust", { rules: [] });
    await patch({ description: "Only this." });
    expect(update).toHaveBeenLastCalledWith("rust", { description: "Only this." });
  });

  it.each([
    ["eleven rules", Array.from({ length: 11 }, () => ({ title: "a" }))],
    ["an empty title", [{ title: " " }]],
    ["a long title", [{ title: "a".repeat(101) }]],
    ["a long description", [{ title: "a", description: "d".repeat(501) }]],
    ["a non-list", "rules"],
  ])("rejects %s", async (_label, rules) => {
    expect((await patch({ rules })).status).toBe(400);
    expect(update).not.toHaveBeenCalled();
  });

  it("counts characters, not UTF-16 units", async () => {
    update.mockResolvedValue({});
    expect((await patch({ rules: [{ title: "🦀".repeat(100) }] })).status).toBe(200);
  });

  it("returns the reasons a name was refused", async () => {
    const res = await createCommunity(
      new NextRequest("http://localhost/api/communities", {
        method: "POST",
        body: JSON.stringify({ name: "kış", description: "x" }),
      }),
    );
    expect((await res.json()).errors).toEqual([
      { field: "name", reason: "non_ascii_characters", invalidChars: ["ı", "ş"] },
    ]);
    expect(create).not.toHaveBeenCalled();
  });

  it("passes on only the machine-readable parts of the API's errors", async () => {
    const res = apiErrorResponse({
      status: 400,
      code: "VALIDATION_FAILED",
      rawBody: {
        errors: [
          { field: "name", reason: "invalid_characters", message: "x", invalid_chars: ["-"] },
        ],
      },
    });
    expect((await res.json()).errors).toEqual([
      { field: "name", reason: "invalid_characters", invalidChars: ["-"] },
    ]);
  });
});

describe("image URL and crop maths", () => {
  it("keeps only the version of an API image URL", () => {
    expect(communityImageSrc("rust", "icon", "https://evil.example/x?v=1&u=2")).toBe(
      "/api/communities/rust/icon?v=1",
    );
    expect(communityImageSrc("rust", "banner", null)).toBeNull();
  });

  it("keeps the frame inside the source at every zoom", () => {
    const source = { width: 1000, height: 1000 };
    const view = clampView({ zoom: 99, centerX: -5, centerY: 5000 }, source, 1);
    expect(cropRect(view, source, 1)).toEqual({ x: 0, y: 750, width: 250, height: 250 });
  });

  it("exports an exact ratio without upscaling", () => {
    const max = { width: 1500, height: 500 };
    expect(outputSize({ width: 4000, height: 1333.3 }, max)).toEqual(max);
    expect(outputSize({ width: 301, height: 100.4 }, max)).toEqual({ width: 300, height: 100 });
  });
});
