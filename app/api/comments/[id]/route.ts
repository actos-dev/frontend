import type { Comment, UpdateCommentInput } from "actos";
import { type NextRequest, NextResponse } from "next/server";
import { getServerClient } from "@/lib/actos";
import { readContentEdit, sendContentEditWithFiles } from "@/lib/content-edit-server";
import { apiErrorResponse } from "@/lib/errors";
import { renderCommentBody } from "@/lib/render/comment-tree";

export const dynamic = "force-dynamic";

interface RouteProps {
  params: Promise<{
    id: string;
  }>;
}

/**
 * GET /api/comments/[id]
 * Retrieves a single comment and its ancestor chain.
 */
export async function GET(_req: NextRequest, props: RouteProps) {
  try {
    const { id } = await props.params;

    if (!id) {
      return apiErrorResponse({
        status: 400,
        code: "VALIDATION_FAILED",
        detail: "comment id is required",
      });
    }

    const client = await getServerClient();
    const detail = await client.comments.get(id);

    return NextResponse.json(
      { ok: true, data: detail },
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
 * PATCH /api/comments/[id]
 * Updates a comment's body or images. Takes JSON (`remove_attachment_ids`
 * takes images off) or `multipart/form-data` with that JSON as `payload` plus
 * new `files`. Requires author ownership.
 */
export async function PATCH(req: NextRequest, props: RouteProps) {
  try {
    const { id } = await props.params;

    if (!id) {
      return apiErrorResponse({
        status: 400,
        code: "VALIDATION_FAILED",
        detail: "comment id is required",
      });
    }

    const edit = await readContentEdit(req);
    if (!edit.ok) {
      return apiErrorResponse({ status: 400, code: "VALIDATION_FAILED", detail: edit.detail });
    }
    const { fields, removeAttachmentIds, files } = edit;
    const body: unknown = fields.body;

    // The body may be left out when only the images change, never blanked.
    if (body !== undefined && (typeof body !== "string" || !body.trim())) {
      return apiErrorResponse({
        status: 400,
        code: "VALIDATION_FAILED",
        detail: "body cannot be blank",
      });
    }

    if (body === undefined && removeAttachmentIds.length === 0 && files.length === 0) {
      return apiErrorResponse({
        status: 400,
        code: "VALIDATION_FAILED",
        detail: "A new body or an image change must be provided",
      });
    }

    const client = await getServerClient();
    const changes = {
      ...(typeof body === "string" ? { body: body.trim() } : {}),
      ...(removeAttachmentIds.length > 0 ? { remove_attachment_ids: removeAttachmentIds } : {}),
    };
    const updated =
      files.length > 0
        ? await sendContentEditWithFiles<Comment>(
            client,
            `/comments/${encodeURIComponent(id)}`,
            changes,
            files,
          )
        : // The SDK type still requires `body`; the API no longer does.
          await client.comments.update(id, changes as UpdateCommentInput);

    return NextResponse.json(
      { ok: true, data: await renderCommentBody(updated) },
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
 * DELETE /api/comments/[id]
 * Soft-deletes a comment. Children replies remain preserved.
 * Requires author or moderator ownership.
 */
export async function DELETE(_req: NextRequest, props: RouteProps) {
  try {
    const { id } = await props.params;

    if (!id) {
      return apiErrorResponse({
        status: 400,
        code: "VALIDATION_FAILED",
        detail: "comment id is required",
      });
    }

    const client = await getServerClient();
    await client.comments.delete(id);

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
