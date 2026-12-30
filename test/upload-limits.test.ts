import { NextRequest } from "next/server";
import { describe, expect, it } from "vitest";
import nextConfig from "@/next.config";
import { proxy } from "@/proxy";

describe("image uploads", () => {
  it("lets the proxy buffer a full set of attachments instead of truncating at 10 MB", () => {
    expect(nextConfig.experimental?.proxyClientMaxBodySize).toBeGreaterThanOrEqual(
      4 * 8 * 1024 * 1024,
    );
  });

  it.each(["/api/posts", "/api/comments"])("refuses an oversized upload to %s with 413", (path) => {
    const response = proxy(
      new NextRequest(`https://actos.com.tr${path}`, {
        method: "POST",
        headers: {
          "content-type": "multipart/form-data; boundary=x",
          "content-length": String(35 * 1024 * 1024),
        },
      }),
    );
    expect(response.status).toBe(413);
  });

  it.each(["/api/posts/c_1", "/api/comments/c_1"])(
    "refuses an oversized edit of %s with 413",
    (path) => {
      const response = proxy(
        new NextRequest(`https://actos.com.tr${path}`, {
          method: "PATCH",
          headers: {
            "content-type": "multipart/form-data; boundary=x",
            "content-length": String(35 * 1024 * 1024),
          },
        }),
      );
      expect(response.status).toBe(413);
    },
  );
});
