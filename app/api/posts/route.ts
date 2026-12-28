import { type NextRequest, NextResponse } from "next/server";
import { getServerClient } from "@/lib/actos";
import { apiErrorResponse } from "@/lib/errors";
import { slugify } from "@/lib/utils";

export const dynamic = "force-dynamic";

function sanitizeTags(raw: unknown): string[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .map((t: unknown) => (typeof t === "string" ? t.trim().toLowerCase() : ""))
    .filter(Boolean);
}

/**
 * POST /api/posts
 * Creates a new post using client.posts.create(...).
 * Accepts either plain JSON (no images) or multipart/form-data
 * (title, body, tags as a JSON-encoded array, and up to four `files` parts),
 * mirroring the SDK's own JSON-vs-multipart split.
 * Returns newly created post's id, slug, and full data.
 */
export async function POST(req: NextRequest) {
  try {
    const contentType = req.headers.get("content-type") || "";

    let title = "";
    let body = "";
    let tags: string[] = [];
    let files: File[] | undefined;
    let idempotencyKey: string | undefined;
    let community: string | undefined;
    let crossPostSource: string | undefined;

    if (contentType.includes("multipart/form-data")) {
      const formData = await req.formData().catch(() => null);
      if (!formData) {
        return apiErrorResponse({
          status: 400,
          code: "VALIDATION_FAILED",
          detail: "Multipart form data could not be parsed",
        });
      }

      const titleField = formData.get("title");
      const bodyField = formData.get("body");
      const tagsField = formData.get("tags");
      const idempotencyField = formData.get("idempotencyKey");
      const communityField = formData.get("community");
      const crossPostField = formData.get("crossPostSource");

      title = typeof titleField === "string" ? titleField.trim() : "";
      body = typeof bodyField === "string" ? bodyField.trim() : "";
      idempotencyKey = typeof idempotencyField === "string" ? idempotencyField : undefined;
      community =
        typeof communityField === "string" && communityField.trim()
          ? communityField.trim().toLowerCase()
          : undefined;
      crossPostSource =
        typeof crossPostField === "string" && crossPostField.trim()
          ? crossPostField.trim()
          : undefined;

      if (typeof tagsField === "string") {
        try {
          tags = sanitizeTags(JSON.parse(tagsField));
        } catch {
          // Publishing without the tags would drop them silently.
          return apiErrorResponse({
            status: 400,
            code: "VALIDATION_FAILED",
            detail: "Tags must be a JSON array of strings",
          });
        }
      }

      const fileParts = formData.getAll("files").filter((f): f is File => f instanceof Blob);
      files = fileParts.length > 0 ? fileParts : undefined;
    } else {
      const json = await req.json().catch(() => null);
      title = typeof json?.title === "string" ? json.title.trim() : "";
      body = typeof json?.body === "string" ? json.body.trim() : "";
      tags = sanitizeTags(json?.tags);
      idempotencyKey = typeof json?.idempotencyKey === "string" ? json.idempotencyKey : undefined;
      community =
        typeof json?.community === "string" && json.community.trim()
          ? json.community.trim().toLowerCase()
          : undefined;
      crossPostSource =
        typeof json?.crossPostSource === "string" && json.crossPostSource.trim()
          ? json.crossPostSource.trim()
          : undefined;
    }

    // A cross-post references a source instead of carrying a title and body:
    // the backend accepts and ignores both when `cross_post_source` is set, so
    // the form skips them entirely (ROADMAP §7.2).
    if (!crossPostSource) {
      if (!title) {
        return apiErrorResponse({
          status: 400,
          code: "VALIDATION_FAILED",
          detail: "Title is required and cannot be blank",
        });
      }

      if (!body) {
        return apiErrorResponse({
          status: 400,
          code: "VALIDATION_FAILED",
          detail: "Body is required and cannot be blank",
        });
      }
    }

    const client = await getServerClient();
    const post = await client.posts.create({
      title,
      body,
      tags,
      community,
      crossPostSource,
      files,
      idempotencyKey,
    });

    const postSlug = (post as unknown as { slug?: string })?.slug || slugify(post.title || "post");

    return NextResponse.json(
      {
        ok: true,
        data: {
          id: post.id,
          slug: postSlug,
          post,
        },
      },
      {
        status: 201,
        headers: {
          "Cache-Control": "private, no-cache, no-store, must-revalidate",
        },
      },
    );
  } catch (error) {
    return apiErrorResponse(error);
  }
}
