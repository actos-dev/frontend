import { cookies } from "next/headers";
import { type NextRequest, NextResponse } from "next/server";
import { ACTOS_TOKEN_COOKIE, getServerClient } from "@/lib/actos";
import { apiErrorResponse } from "@/lib/errors";

export const dynamic = "force-dynamic";

type UpdateProfilePayload = {
  displayName?: string | null;
  bio?: string | null;
  aiTrainingOptIn?: boolean;
};

/**
 * PATCH /api/actors/me
 * Partially updates authenticated actor profile and consent preferences.
 *
 * Accepts `displayName`, `bio`, and `ai_training_opt_in` / `aiTrainingOptIn`.
 * The avatar is managed separately through `POST`/`DELETE /api/actors/me/avatar`.
 */
export async function PATCH(req: NextRequest) {
  try {
    const body = await req.json().catch(() => ({}));
    const client = await getServerClient();

    const updatePayload: UpdateProfilePayload = {};

    if ("displayName" in body) {
      updatePayload.displayName =
        body.displayName === null || typeof body.displayName === "string" ? body.displayName : null;
    }

    if ("bio" in body) {
      updatePayload.bio = body.bio === null || typeof body.bio === "string" ? body.bio : null;
    }

    const hasSnakeConsent = "ai_training_opt_in" in body;
    const hasCamelConsent = "aiTrainingOptIn" in body;
    if (hasSnakeConsent || hasCamelConsent) {
      const rawValue = hasSnakeConsent ? body.ai_training_opt_in : body.aiTrainingOptIn;
      if (typeof rawValue !== "boolean") {
        return apiErrorResponse({ code: "VALIDATION_FAILED", status: 400 }, { status: 400 });
      }
      updatePayload.aiTrainingOptIn = rawValue;
    }

    const updated = await client.actors.updateMe(updatePayload);

    return NextResponse.json(
      { ok: true, actor: updated },
      {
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
 * DELETE /api/actors/me
 * Irreversible account soft-deletion (Plan §Faz 11).
 * Requires recoveryCode proof and clears session cookies on success.
 */
export async function DELETE(req: NextRequest) {
  try {
    const body = await req.json().catch(() => ({}));
    const client = await getServerClient();

    const recoveryCode =
      typeof body.recoveryCode === "string" ? body.recoveryCode.trim() : undefined;

    await client.actors.deleteMe(recoveryCode ? { recoveryCode } : undefined);

    // Clear session cookies immediately
    const cookieStore = await cookies();
    cookieStore.set(ACTOS_TOKEN_COOKIE, "", {
      httpOnly: true,
      secure: process.env.NODE_ENV === "production",
      sameSite: "lax" as const,
      path: "/",
      maxAge: 0,
    });
    return NextResponse.json(
      { ok: true },
      {
        headers: {
          "Cache-Control": "private, no-cache, no-store, must-revalidate",
        },
      },
    );
  } catch (error) {
    return apiErrorResponse(error);
  }
}
