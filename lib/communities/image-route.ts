import { cookies } from "next/headers";
import { type NextRequest, NextResponse } from "next/server";
import {
  ACTOS_TOKEN_COOKIE,
  CLIENT_HEADERS,
  getActosApiUrl,
  getServerClient,
  visitorHeaders,
} from "@/lib/actos";
import { type CommunityImageKind, MAX_UPLOAD_BYTES } from "@/lib/backend-limits";
import { deleteCommunityImage, uploadCommunityImage } from "@/lib/communities/fetchers";
import { apiErrorResponse } from "@/lib/errors";

interface RouteParams {
  params: Promise<{ name: string }>;
}

/** Wider than the creation rule, but never a character that could change the upstream path. */
const SAFE_NAME = /^[A-Za-z0-9_]{1,64}$/;
const NO_STORE = "private, no-store";
const MUTATION_HEADERS = { "Cache-Control": "private, no-cache, no-store, must-revalidate" };

function emptyResponse(status: number): NextResponse {
  return new NextResponse(null, { status, headers: { "Cache-Control": NO_STORE } });
}

async function communityNameOf({ params }: RouteParams): Promise<string | null> {
  const { name } = await params;
  return SAFE_NAME.test(name || "") ? name : null;
}

function invalidName() {
  return apiErrorResponse({ status: 404, code: "NOT_FOUND" });
}

/**
 * Handlers for `/api/communities/[name]/icon` and `/banner`.
 *
 * `GET` forwards the session because a private community's images need the API
 * key. It only lets a response be cached when the API itself marks it `public`,
 * which it does solely for the current image of a public community: identical
 * for every reader. Everything else is `private, no-store`.
 */
export function communityImageHandlers(kind: CommunityImageKind) {
  async function GET(req: NextRequest, route: RouteParams) {
    const name = await communityNameOf(route);
    if (!name) return emptyResponse(404);

    const headers = new Headers({ ...CLIENT_HEADERS, ...(await visitorHeaders()) });
    const token = (await cookies()).get(ACTOS_TOKEN_COOKIE)?.value;
    if (token) headers.set("Authorization", `Bearer ${token}`);
    const validator = req.headers.get("if-none-match");
    if (validator) headers.set("If-None-Match", validator);

    const version = req.nextUrl.searchParams.get("v");
    const query = version ? `?v=${encodeURIComponent(version)}` : "";

    let upstream: Response;
    try {
      upstream = await fetch(`${getActosApiUrl()}/communities/${name}/${kind}${query}`, {
        headers,
        cache: "no-store",
        signal: AbortSignal.timeout(10_000),
      });
    } catch {
      return emptyResponse(503);
    }

    if (upstream.status !== 200 && upstream.status !== 304) return emptyResponse(upstream.status);

    const contentType = upstream.headers.get("content-type") ?? "";
    if (upstream.status === 200 && !contentType.startsWith("image/")) return emptyResponse(502);

    const cacheControl = upstream.headers.get("cache-control") ?? "";
    const response = new Headers({
      "Cache-Control": cacheControl.startsWith("public") ? cacheControl : NO_STORE,
      "X-Content-Type-Options": "nosniff",
    });
    if (contentType) response.set("Content-Type", contentType);
    const etag = upstream.headers.get("etag");
    if (etag) response.set("ETag", etag);

    return new NextResponse(upstream.body, { status: upstream.status, headers: response });
  }

  async function POST(req: NextRequest, route: RouteParams) {
    try {
      const name = await communityNameOf(route);
      if (!name) return invalidName();

      const formData = await req.formData().catch(() => null);
      const file = formData?.get("file");
      if (!(file instanceof Blob)) {
        return apiErrorResponse(
          { status: 400, code: "VALIDATION_FAILED" },
          { fallbackMessage: "File field is required in form data" },
        );
      }
      if (file.size > MAX_UPLOAD_BYTES) {
        return apiErrorResponse({ status: 413, code: "PAYLOAD_TOO_LARGE" });
      }

      const client = await getServerClient();
      const url = await uploadCommunityImage(client, name, kind, file);

      return NextResponse.json({ ok: true, url }, { status: 201, headers: MUTATION_HEADERS });
    } catch (error) {
      return apiErrorResponse(error);
    }
  }

  async function DELETE(_req: NextRequest, route: RouteParams) {
    try {
      const name = await communityNameOf(route);
      if (!name) return invalidName();

      const client = await getServerClient();
      await deleteCommunityImage(client, name, kind);

      return NextResponse.json({ ok: true }, { headers: MUTATION_HEADERS });
    } catch (error) {
      return apiErrorResponse(error);
    }
  }

  return { GET, POST, DELETE };
}
