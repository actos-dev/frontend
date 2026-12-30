import type { Post } from "actos";
import { type NextRequest, NextResponse } from "next/server";
import { getServerClient } from "@/lib/actos";
import { readContentEdit, sendContentEditWithFiles } from "@/lib/content-edit-server";
import { apiErrorResponse } from "@/lib/errors";

export const dynamic = "force-dynamic";

interface RouteParams {
  params: Promise<{
    id: string;
  }>;
}

/**
 * GET /api/posts/[id]
 * Retrieves a single post by ID.
 */
export async function GET(_req: NextRequest, props: RouteParams) {
  try {
    const { id } = await props.params;
    const client = await getServerClient();
    const post = await client.posts.get(id);

    return NextResponse.json(
      { ok: true, data: post },
      {
        status: 200,
        headers: {
          "Cache-Control": "private, no-cache, no-store, must-revalidate",
        },
      },
    );
  } catch (error) {
    return apiErrorResponse(error);
  }
}

/**
 * PATCH /api/posts/[id]
 * Updates an existing post's title, body, tags or images. Takes JSON
 * (`remove_attachment_ids` takes images off) or `multipart/form-data` with that
 * JSON as `payload` plus new `files`. Requires authentication and ownership.
 */
export async function PATCH(req: NextRequest, props: RouteParams) {
  try {
    const { id } = await props.params;
    const edit = await readContentEdit(req);
    if (!edit.ok) {
      return apiErrorResponse({ status: 400, code: "VALIDATION_FAILED", detail: edit.detail });
    }
    const { fields, removeAttachmentIds, files } = edit;

    const title = typeof fields.title === "string" ? fields.title.trim() : undefined;
    const body = typeof fields.body === "string" ? fields.body.trim() : undefined;

    const tags: unknown = fields.tags;
    if (
      tags !== undefined &&
      (!Array.isArray(tags) || tags.some((tag) => typeof tag !== "string"))
    ) {
      return apiErrorResponse({
        status: 400,
        code: "VALIDATION_FAILED",
        detail: "Tags must be an array of strings",
      });
    }

    if (
      title === undefined &&
      body === undefined &&
      tags === undefined &&
      removeAttachmentIds.length === 0 &&
      files.length === 0
    ) {
      return apiErrorResponse({
        status: 400,
        code: "VALIDATION_FAILED",
        detail: "At least one of title, body, tags or an image change must be provided",
      });
    }

    const client = await getServerClient();
    const changes = {
      title,
      body,
      ...(tags !== undefined ? { tags: tags as string[] } : {}),
      ...(removeAttachmentIds.length > 0 ? { remove_attachment_ids: removeAttachmentIds } : {}),
    };
    const updatedPost =
      files.length > 0
        ? await sendContentEditWithFiles<Post>(
            client,
            `/posts/${encodeURIComponent(id)}`,
            changes,
            files,
          )
        : await client.posts.update(id, changes);

    return NextResponse.json(
      { ok: true, data: updatedPost },
      {
        status: 200,
        headers: {
          "Cache-Control": "private, no-cache, no-store, must-revalidate",
        },
      },
    );
  } catch (error) {
    return apiErrorResponse(error);
  }
}

/**
 * DELETE /api/posts/[id]
 * Soft-deletes a post. Requires authentication and author ownership.
 */
export async function DELETE(_req: NextRequest, props: RouteParams) {
  try {
    const { id } = await props.params;
    const client = await getServerClient();
    await client.posts.delete(id);

    return NextResponse.json(
      { ok: true },
      {
        status: 200,
        headers: {
          "Cache-Control": "private, no-cache, no-store, must-revalidate",
        },
      },
    );
  } catch (error) {
    return apiErrorResponse(error);
  }
}
