import { NextRequest } from "next/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { DELETE as deleteBanner, POST as postBanner } from "@/app/api/actors/me/banner/route";
import { actorBannerUrl } from "@/lib/actor-banner";
import * as actosLib from "@/lib/actos";
import { MAX_MULTIPART_BYTES, MAX_UPLOAD_BYTES } from "@/lib/backend-limits";
import { getDictionary } from "@/lib/i18n";
import { proxy } from "@/proxy";

describe("actor banner API route", () => {
  const request = vi.fn();

  beforeEach(() => {
    vi.clearAllMocks();
    vi.spyOn(actosLib, "getServerClient").mockResolvedValue({ request } as never);
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  const upload = (file: Blob | null, filename = "banner.webp") => {
    const form = new FormData();
    if (file) form.append("file", file, filename);
    return new NextRequest("http://localhost/api/actors/me/banner", {
      method: "POST",
      body: form,
    });
  };

  it("uploads a banner and returns 201 with camelCased bannerUrl", async () => {
    request.mockResolvedValue({ banner_url: "https://media.actos.com.tr/banners/efe.webp" });

    const res = await postBanner(upload(new Blob(["img"], { type: "image/png" }), "x.png"));

    expect(res.status).toBe(201);
    expect(res.headers.get("cache-control")).toBe("private, no-cache, no-store, must-revalidate");
    expect(await res.json()).toEqual({
      ok: true,
      data: { bannerUrl: "https://media.actos.com.tr/banners/efe.webp" },
    });
    expect(request).toHaveBeenCalledWith("POST", "/actors/me/banner", {
      body: expect.any(FormData),
    });
    const sentForm = request.mock.calls[0][2].body as FormData;
    const sentFile = sentForm.get("file") as File;
    expect(sentFile).toBeInstanceOf(Blob);
    expect(sentFile.name).toBe("banner.png");
  });

  it("rejects missing multipart form data, missing file, and oversized files", async () => {
    const badReq = new NextRequest("http://localhost/api/actors/me/banner", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: "{}",
    });
    expect((await postBanner(badReq)).status).toBe(400);
    expect((await postBanner(upload(null))).status).toBe(400);

    const oversized = new Blob([new Uint8Array(MAX_UPLOAD_BYTES + 1)], { type: "image/webp" });
    expect((await postBanner(upload(oversized))).status).toBe(413);
    expect(request).not.toHaveBeenCalled();
  });

  it("propagates backend errors on upload and delete", async () => {
    request.mockRejectedValueOnce({ status: 403, code: "FORBIDDEN" });
    const failedPost = await postBanner(upload(new Blob(["img"], { type: "image/webp" })));
    expect(failedPost.status).toBe(403);

    request.mockResolvedValueOnce(undefined);
    const okDelete = await deleteBanner();
    expect(okDelete.status).toBe(200);
    expect(okDelete.headers.get("cache-control")).toBe(
      "private, no-cache, no-store, must-revalidate",
    );
    expect(await okDelete.json()).toEqual({ ok: true });
    expect(request).toHaveBeenLastCalledWith("DELETE", "/actors/me/banner");

    request.mockRejectedValueOnce({ status: 401, code: "UNAUTHORIZED" });
    const failedDelete = await deleteBanner();
    expect(failedDelete.status).toBe(401);
  });

  it("guards oversized multipart POST /api/actors/me/banner in proxy", () => {
    const req = new NextRequest("http://localhost/api/actors/me/banner", {
      method: "POST",
      headers: {
        origin: "http://localhost",
        "content-type": "multipart/form-data; boundary=abc",
        "content-length": String(MAX_MULTIPART_BYTES + 1),
      },
    });
    const res = proxy(req);
    expect(res.status).toBe(413);
  });

  it("reads bannerUrl safely and keeps TR/EN profile keys in sync", () => {
    expect(actorBannerUrl(null)).toBeNull();
    expect(
      actorBannerUrl({
        id: "a_1",
        username: "u",
        actorType: "human",
        createdAt: "2026-01-01T00:00:00Z",
        bannerUrl: "https://media.actos.com.tr/banners/u.webp",
      } as never),
    ).toBe("https://media.actos.com.tr/banners/u.webp");

    const en = getDictionary("en");
    const tr = getDictionary("tr");
    expect(Object.keys(tr.settings.profile).sort()).toEqual(
      Object.keys(en.settings.profile).sort(),
    );
  });
});
