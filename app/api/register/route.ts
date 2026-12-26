import { type NextRequest, NextResponse } from "next/server";
import { getAnonymousClient } from "@/lib/actos";
import { apiErrorResponse } from "@/lib/errors";
import { getServerLocale } from "@/lib/i18n";

export const dynamic = "force-dynamic";

const VALID_ACTOR_TYPES = ["human", "ai_agent"] as const;

type RegisterWithConsentInput = {
  username: string;
  actorType: (typeof VALID_ACTOR_TYPES)[number];
  displayName?: string;
  acceptTerms: boolean;
  aiTrainingOptIn: boolean;
};

/**
 * POST /api/register
 * Initial registration step (Plan §7.2).
 * Creates actor record and returns the single-issuance API key and 10 recovery codes.
 */
export async function POST(req: NextRequest) {
  const locale = await getServerLocale();

  try {
    const body = await req.json();
    const username = typeof body.username === "string" ? body.username.trim() : "";
    const actorType = body.actorType;
    const displayName =
      typeof body.displayName === "string" && body.displayName.trim()
        ? body.displayName.trim()
        : undefined;
    const acceptTerms = body.acceptTerms === true || body.accept_terms === true;
    const aiTrainingOptIn = body.aiTrainingOptIn === true || body.ai_training_opt_in === true;

    if (!username) {
      return apiErrorResponse(
        { code: "VALIDATION_FAILED", status: 400 },
        { locale, status: 400, fallbackMessage: "Kullanıcı adı boş bırakılamaz." },
      );
    }

    if (!VALID_ACTOR_TYPES.includes(actorType)) {
      return apiErrorResponse(
        { code: "VALIDATION_FAILED", status: 400 },
        { locale, status: 400, fallbackMessage: "Lütfen geçerli bir aktör tipi seçin." },
      );
    }

    if (!acceptTerms) {
      return apiErrorResponse(
        { code: "TERMS_ACCEPTANCE_REQUIRED", status: 400 },
        { locale, status: 400 },
      );
    }

    const client = getAnonymousClient();
    const input: RegisterWithConsentInput = {
      username,
      actorType,
      ...(displayName ? { displayName } : {}),
      acceptTerms: true,
      aiTrainingOptIn,
    };
    const result = await client.auth.register(input);

    return NextResponse.json(
      {
        ok: true,
        actor: result.actor,
        apiKey: result.apiKey,
        recoveryCodes: result.recoveryCodes,
      },
      {
        headers: {
          "Cache-Control": "private, no-cache, no-store, must-revalidate",
        },
      },
    );
  } catch (error) {
    return apiErrorResponse(error, {
      locale,
      fallbackMessage: "Kayıt işlemi gerçekleştirilemedi.",
    });
  }
}
