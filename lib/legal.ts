import fs from "node:fs";
import path from "node:path";
import "server-only";
import { CLIENT_HEADERS, getActosApiUrl } from "@/lib/actos";
import { getDictionary, type Locale } from "@/lib/i18n";

/** The four published legal documents (ROADMAP.md D-07). */
export type LegalDocumentId = "terms" | "privacy" | "cookies" | "rules";

export interface LegalDocumentPayload {
  content: string;
  effectiveDate: string;
  version: string;
  source: "backend" | "fallback";
}

interface BackendLegalResponse {
  document?: unknown;
  version?: unknown;
  effective_date?: unknown;
  lang?: unknown;
  content?: unknown;
}

const LEGAL_CONTENT_DIR = path.join(process.cwd(), "content", "legal");
const LEGAL_REVALIDATE_SECONDS = 300;
const LEGAL_FETCH_TIMEOUT_MS = 5000;

const fallbackCache = new Map<string, string>();

/**
 * Formats an ISO calendar date (`YYYY-MM-DD`) for display without timezone drift.
 * Non-ISO strings are returned verbatim.
 */
export function formatLegalDate(raw: string, locale: Locale): string {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(raw.trim());
  if (!match) return raw;

  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const date = new Date(Date.UTC(year, month - 1, day));
  if (
    date.getUTCFullYear() !== year ||
    date.getUTCMonth() !== month - 1 ||
    date.getUTCDate() !== day
  ) {
    return raw;
  }

  if (locale === "tr") {
    return `${match[3]}.${match[2]}.${match[1]}`;
  }
  return new Intl.DateTimeFormat("en-GB", {
    day: "numeric",
    month: "long",
    year: "numeric",
    timeZone: "UTC",
  }).format(date);
}

/**
 * Reads the bundled fallback copy of one legal document for the active locale.
 * Preformatted plain text, returned verbatim: no markdown conversion, no truncation.
 */
export function getLegalDocument(documentId: LegalDocumentId, locale: Locale): string {
  const cacheKey = `${documentId}.${locale}`;
  const cached = fallbackCache.get(cacheKey);
  if (cached !== undefined) {
    return cached;
  }

  const text = fs.readFileSync(path.join(LEGAL_CONTENT_DIR, `${documentId}.${locale}.txt`), "utf8");
  fallbackCache.set(cacheKey, text);
  return text;
}

/**
 * Fetches a legal document from the backend (`GET /legal/{doc}?lang={tr|en}`),
 * which is the shared source of truth across web and mobile. Caches server-side
 * via Next.js revalidation and falls back to the synced local copy in
 * `content/legal/*.txt` if the backend is unavailable.
 */
export async function fetchLegalDocument(
  documentId: LegalDocumentId,
  locale: Locale,
): Promise<LegalDocumentPayload> {
  const url = `${getActosApiUrl()}/legal/${documentId}?lang=${locale}`;

  try {
    const response = await fetch(url, {
      headers: CLIENT_HEADERS,
      next: { revalidate: LEGAL_REVALIDATE_SECONDS },
      signal: AbortSignal.timeout(LEGAL_FETCH_TIMEOUT_MS),
    });

    if (response.ok) {
      const data = (await response.json()) as BackendLegalResponse;
      if (typeof data.content === "string" && data.content.trim().length > 0) {
        const rawDate =
          typeof data.effective_date === "string" && data.effective_date.trim()
            ? data.effective_date.trim()
            : typeof data.version === "string" && data.version.trim()
              ? data.version.trim()
              : "";
        const version =
          typeof data.version === "string" && data.version.trim() ? data.version.trim() : rawDate;

        return {
          content: data.content,
          effectiveDate: rawDate
            ? formatLegalDate(rawDate, locale)
            : getDictionary(locale).legal.updated,
          version,
          source: "backend",
        };
      }
    }
  } catch {
    // Fall back to the synced bundled copy when the backend cannot be reached.
  }

  return {
    content: getLegalDocument(documentId, locale),
    effectiveDate: getDictionary(locale).legal.updated,
    version: "2026-12-29",
    source: "fallback",
  };
}
