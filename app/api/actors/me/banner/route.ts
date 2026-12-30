import { type NextRequest, NextResponse } from "next/server";
import { getServerClient } from "@/lib/actos";
import { MAX_UPLOAD_BYTES } from "@/lib/backend-limits";
import { apiErrorResponse } from "@/lib/errors";

export const dynamic = "force-dynamic";

const MUTATION_HEADERS = {
  "Cache-Control": "private, no-cache, no-store, must-revalidate",
};

function bannerExtension(mimeType: string): string {
  switch (mimeType) {
    case "image/png":
      return "png";
    case "image/jpeg":
      return "jpg";
    case "image/gif":
      return "gif";
    default:
      return "webp";
  }
}

/**
 * POST /api/actors/me/banner
 * Uploads or replaces the authenticated actor's 3:1 profile banner.
 * The backend crops/resizes to WebP (<=1500x500), strips EXIF, and returns
 * `201 {"banner_url": "..."}`.
 */
export async function POST(req: NextRequest) {
  try {
    const formData = await req.formData().catch(() => null);
    if (!formData) {
      return apiErrorResponse(
        { status: 400, code: "VALIDATION_FAILED" },
        { fallbackMessage: "Multipart form data is required" },
      );
    }

    const file = formData.get("file");
    if (!file || !(file instanceof Blob)) {
      return apiErrorResponse(
        { status: 400, code: "VALIDATION_FAILED" },
        { fallbackMessage: "File field is required in form data" },
      );
    }

    if (file.size > MAX_UPLOAD_BYTES) {
      return apiErrorResponse({ status: 413, code: "PAYLOAD_TOO_LARGE" });
    }

    const forwardForm = new FormData();
    forwardForm.append("file", file, `banner.${bannerExtension(file.type)}`);

    const client = await getServerClient();
    const data = await client.request<{ banner_url?: string }>("POST", "/actors/me/banner", {
      body: forwardForm,
    });

    return NextResponse.json(
      { ok: true, data: { bannerUrl: data?.banner_url ?? null } },
      { status: 201, headers: MUTATION_HEADERS },
    );
  } catch (error) {
    return apiErrorResponse(error);
  }
}

/**
 * DELETE /api/actors/me/banner
 * Removes the authenticated actor's profile banner. Idempotent (`204`).
 */
export async function DELETE() {
  try {
    const client = await getServerClient();
    await client.request("DELETE", "/actors/me/banner");

    return NextResponse.json({ ok: true }, { headers: MUTATION_HEADERS });
  } catch (error) {
    return apiErrorResponse(error);
  }
}
