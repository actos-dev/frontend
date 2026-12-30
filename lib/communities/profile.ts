import type { Community } from "actos";
import {
  COMMUNITY_MAX_RULES,
  COMMUNITY_RULE_DESCRIPTION_MAX,
  COMMUNITY_RULE_TITLE_MAX,
  type CommunityImageKind,
} from "@/lib/backend-limits";

export interface CommunityRule {
  title: string;
  description: string | null;
}

/**
 * The profile fields of a community. The SDK release in use predates them in its
 * types, but it camel-cases every response key, so they arrive at runtime.
 * `onlineCount` is only on the detail response and is null when unknown.
 */
export type CommunityProfile = Community & {
  iconUrl?: string | null;
  bannerUrl?: string | null;
  rules?: CommunityRule[] | null;
  onlineCount?: number | null;
};

export function communityProfile(community: Community): CommunityProfile {
  return community as CommunityProfile;
}

/**
 * Turns an API image URL into this app's own image route. The API URL may be
 * relative to the API origin, and a private image needs the session's API key,
 * so the browser never loads it directly. Only the version is carried over.
 */
export function communityImageSrc(
  name: string,
  kind: CommunityImageKind,
  apiUrl: string | null | undefined,
): string | null {
  if (!apiUrl) return null;
  let version: string | null = null;
  try {
    version = new URL(apiUrl, "http://api.invalid").searchParams.get("v");
  } catch {
    return null;
  }
  const query = version ? `?v=${encodeURIComponent(version)}` : "";
  return `/api/communities/${encodeURIComponent(name)}/${kind}${query}`;
}

/** Mirrors the backend's text normalization closely enough to count characters. */
export function normalizeRuleText(raw: string): string {
  return raw
    .replace(/\r\n?/g, "\n")
    .replace(/[\u200B-\u200D\u2060\uFEFF\u00AD\u202A-\u202E\u2066-\u2069]/g, "")
    .normalize("NFC")
    .trim();
}

export function characterCount(raw: string): number {
  return [...normalizeRuleText(raw)].length;
}

export type RuleIssue = "title_required" | "title_too_long" | "description_too_long";

export function ruleIssues(rule: { title: string; description?: string | null }): RuleIssue[] {
  const issues: RuleIssue[] = [];
  const titleLength = characterCount(rule.title);
  if (titleLength === 0) issues.push("title_required");
  if (titleLength > COMMUNITY_RULE_TITLE_MAX) issues.push("title_too_long");
  if (characterCount(rule.description ?? "") > COMMUNITY_RULE_DESCRIPTION_MAX) {
    issues.push("description_too_long");
  }
  return issues;
}

/**
 * Reads a `rules` array from an untrusted request body. Returns the normalized
 * list, or null when it breaks a limit or has the wrong shape.
 */
export function parseRules(value: unknown): CommunityRule[] | null {
  if (!Array.isArray(value) || value.length > COMMUNITY_MAX_RULES) return null;
  const rules: CommunityRule[] = [];
  for (const item of value) {
    if (!item || typeof item !== "object") return null;
    const { title, description } = item as { title?: unknown; description?: unknown };
    if (typeof title !== "string") return null;
    if (description !== undefined && description !== null && typeof description !== "string") {
      return null;
    }
    if (ruleIssues({ title, description }).length > 0) return null;
    rules.push({
      title: normalizeRuleText(title),
      description: normalizeRuleText(description ?? "") || null,
    });
  }
  return rules;
}
