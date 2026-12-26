import type { WhoamiResponse } from "actos";

export interface ConsentSummary {
  aiTrainingOptIn?: boolean;
  ai_training_opt_in?: boolean;
  aiTrainingOptInAt?: string | null;
  ai_training_opt_in_at?: string | null;
}

export type WhoamiWithConsent = Partial<WhoamiResponse> & {
  consent?: ConsentSummary | null;
};

/**
 * Reads the actor's AI training consent preference from a `whoami` response.
 * The Actos SDK converts snake_case response keys to camelCase, so both forms
 * are accepted and default to `false` when omitted.
 */
export function readAiTrainingOptIn(whoami: WhoamiWithConsent): boolean {
  if (typeof whoami.consent?.aiTrainingOptIn === "boolean") {
    return whoami.consent.aiTrainingOptIn;
  }
  if (typeof whoami.consent?.ai_training_opt_in === "boolean") {
    return whoami.consent.ai_training_opt_in;
  }
  return false;
}
