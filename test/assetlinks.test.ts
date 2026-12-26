import fs from "node:fs";
import path from "node:path";
import { NextRequest } from "next/server";
import { describe, expect, it } from "vitest";
import { proxy } from "@/proxy";

interface AssetLinkStatement {
  relation: string[];
  target: {
    namespace: string;
    package_name: string;
    sha256_cert_fingerprints: string[];
  };
}

const SHA256_FINGERPRINT_PATTERN = /^[0-9A-F]{2}(?::[0-9A-F]{2}){31}$/;
const EXPECTED_PACKAGE_NAME = "tr.com.actos.mobile";
const EXPECTED_FINGERPRINT =
  "7C:09:80:7D:09:9B:2A:DB:38:A5:52:5C:81:55:CA:82:5C:7D:7F:FE:11:9D:77:0C:94:5E:9A:12:61:BC:A3:E5";

describe("Android Digital Asset Links", () => {
  const assetLinksPath = path.resolve(process.cwd(), "public/.well-known/assetlinks.json");

  it("publishes a valid assetlinks.json for tr.com.actos.mobile", () => {
    expect(fs.existsSync(assetLinksPath)).toBe(true);
    const statements = JSON.parse(fs.readFileSync(assetLinksPath, "utf8")) as AssetLinkStatement[];

    expect(Array.isArray(statements)).toBe(true);
    expect(statements.length).toBeGreaterThan(0);

    const mobileStatement = statements.find(
      (entry) =>
        entry.target?.namespace === "android_app" &&
        entry.target?.package_name === EXPECTED_PACKAGE_NAME,
    );
    expect(mobileStatement).toBeDefined();
    expect(mobileStatement?.relation).toContain("delegate_permission/common.handle_all_urls");
    expect(mobileStatement?.target.sha256_cert_fingerprints.length).toBeGreaterThan(0);

    for (const fingerprint of mobileStatement?.target.sha256_cert_fingerprints ?? []) {
      expect(fingerprint).toMatch(SHA256_FINGERPRINT_PATTERN);
    }
    expect(mobileStatement?.target.sha256_cert_fingerprints).toContain(EXPECTED_FINGERPRINT);
  });

  it("allows /.well-known/assetlinks.json through proxy without redirect", () => {
    const response = proxy(
      new NextRequest("https://actos.com.tr/.well-known/assetlinks.json", { method: "GET" }),
    );

    expect(response.status).toBe(200);
    expect(response.headers.get("location")).toBeNull();
  });
});
