import { type NextRequest, NextResponse } from "next/server";
import { getServerClient, hasSessionCookie } from "@/lib/actos";
import { apiErrorResponse } from "@/lib/errors";
import { SAVE_LOOKUP_LIMIT } from "@/lib/saved-status";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  try {
    if (!(await hasSessionCookie())) {
      return apiErrorResponse({ status: 401, code: "MISSING_CREDENTIALS" });
    }

    const ids = (req.nextUrl.searchParams.get("content_ids") ?? "")
      .split(",")
      .map((id) => id.trim())
      .filter(Boolean);
    if (ids.length > SAVE_LOOKUP_LIMIT) {
      return apiErrorResponse({ status: 400, code: "VALIDATION_FAILED" });
    }

    const client = await getServerClient();
    const data = await client.request<{ saved: string[] }>("GET", "/me/saves/status", {
      query: { content_ids: ids.join(",") },
    });
    return NextResponse.json(data, { headers: { "Cache-Control": "private, no-store" } });
  } catch (error) {
    return apiErrorResponse(error);
  }
}
