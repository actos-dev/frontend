/**
 * Community/username handle rules.
 *
 * Community names follow exactly the same format and reserved list as actor
 * usernames (COMMUNITY_PLAN.md §10, backend `actos-core::text`): 3-32
 * characters of lowercase ASCII letters, digits and underscore, and none of
 * the reserved names. The reserved list is duplicated from
 * `RESERVED_COMMUNITY_NAMES` in `actos-core/src/text.rs`; the two are kept in
 * sync by the backend's own migration test.
 *
 * Validating optimistically in the browser is a courtesy, not authority: the
 * API still rejects a reserved or malformed name with `400`, and the create
 * form surfaces that honestly.
 */
export const HANDLE_MIN_LENGTH = 3;
export const HANDLE_MAX_LENGTH = 32;
export const HANDLE_PATTERN = /^[a-z0-9_]{3,32}$/;

export const RESERVED_COMMUNITY_NAMES: readonly string[] = [
  "admin",
  "administrator",
  "actos",
  "api",
  "root",
  "system",
  "moderator",
  "support",
  "help",
  "about",
  "me",
  "null",
  "undefined",
];

export type HandleValidationError = "invalid" | "reserved" | null;

/** The reason codes the API reports for a community name in `errors[].reason`. */
export const NAME_ISSUE_REASONS = [
  "reserved_name",
  "too_short",
  "too_long",
  "non_ascii_characters",
  "uppercase_characters",
  "invalid_characters",
  "already_taken",
] as const;

export type NameIssueReason = (typeof NAME_ISSUE_REASONS)[number];

export interface NameIssue {
  reason: NameIssueReason;
  invalidChars: string[];
}

export interface HandleValidation {
  ok: boolean;
  normalized: string;
  error: HandleValidationError;
  /** Every broken rule, in the order the API reports them. */
  issues: NameIssue[];
}

const INVISIBLE = /[\u200B-\u200D\u2060\uFEFF\u00AD\u202A-\u202E\u2066-\u2069]/g;
const MAX_REPORTED_CHARS = 16;

/** Lowercases A-Z only, so that no non-ASCII letter is silently turned into an ASCII one. */
export function lowercaseAscii(raw: string): string {
  return raw.replace(/[A-Z]/g, (letter) => letter.toLowerCase());
}

/** Trims and normalizes like the API does, plus the ASCII lowercasing the web offers. */
export function normalizeHandle(raw: string): string {
  return lowercaseAscii(raw.replace(INVISIBLE, "").normalize("NFC").trim());
}

function characterIssues(characters: string[]): NameIssue[] {
  const nonAscii = new Set<string>();
  const uppercase = new Set<string>();
  const invalid = new Set<string>();

  for (const char of characters) {
    if (/^[a-z0-9_]$/.test(char)) continue;
    const bucket =
      (char.codePointAt(0) ?? 0) > 127 ? nonAscii : /^[A-Z]$/.test(char) ? uppercase : invalid;
    if (bucket.size < MAX_REPORTED_CHARS) bucket.add(char);
  }

  return (
    [
      ["non_ascii_characters", nonAscii],
      ["uppercase_characters", uppercase],
      ["invalid_characters", invalid],
    ] as const
  )
    .filter(([, bucket]) => bucket.size > 0)
    .map(([reason, bucket]) => ({ reason, invalidChars: [...bucket] }));
}

/**
 * Validates a community name. Reserved names are reported before format
 * errors, mirroring the backend so a name like `me` says "reserved" rather
 * than "too short".
 */
export function validateCommunityName(raw: string): HandleValidation {
  const normalized = normalizeHandle(raw);

  if (RESERVED_COMMUNITY_NAMES.includes(normalized)) {
    return {
      ok: false,
      normalized,
      error: "reserved",
      issues: [{ reason: "reserved_name", invalidChars: [] }],
    };
  }

  const characters = [...normalized];
  const issues: NameIssue[] = [];
  if (characters.length < HANDLE_MIN_LENGTH) {
    issues.push({ reason: "too_short", invalidChars: [] });
  } else if (characters.length > HANDLE_MAX_LENGTH) {
    issues.push({ reason: "too_long", invalidChars: [] });
  }
  issues.push(...characterIssues(characters));

  const ok = issues.length === 0;
  return { ok, normalized, error: ok ? null : "invalid", issues };
}

/** Reads the name issues out of a problem body's `errors` array. */
export function nameIssuesFromProblem(errors: unknown): NameIssue[] {
  if (!Array.isArray(errors)) return [];
  const issues: NameIssue[] = [];
  for (const item of errors) {
    if (!item || typeof item !== "object") continue;
    const { field, reason, invalidChars } = item as Record<string, unknown>;
    if (field !== "name" || !(NAME_ISSUE_REASONS as readonly unknown[]).includes(reason)) continue;
    issues.push({
      reason: reason as NameIssueReason,
      invalidChars: Array.isArray(invalidChars)
        ? invalidChars.filter((char): char is string => typeof char === "string")
        : [],
    });
  }
  return issues;
}

/** The localized sentence for one broken name rule. */
export function nameIssueMessage(
  issue: NameIssue,
  t: (key: string, params?: Record<string, string | number>) => string,
): string {
  const chars = issue.invalidChars
    .map((char) => (char === " " ? t("communities.create_form.name_errors.space") : char))
    .join(", ");
  return t(`communities.create_form.name_errors.${issue.reason}`, { chars });
}
