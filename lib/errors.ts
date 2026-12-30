import { ActosAPIError, ActosTransportError, APIConnectionError, APITimeoutError } from "actos";
import { NextResponse } from "next/server";
import {
  ACTOS_ERROR_CODES,
  type ActosErrorCode,
  isActosErrorCode,
  mapErrorCodeToMessage,
} from "@/lib/error-codes";
import { DEFAULT_LOCALE, type Locale } from "@/lib/i18n";
import { rateLimitMessage } from "@/lib/rate-limit";

// Re-exported so existing server-side importers keep one entry point.
export { ACTOS_ERROR_CODES, type ActosErrorCode, isActosErrorCode, mapErrorCodeToMessage };

export interface ProblemDetails {
  type: string;
  title: string;
  status: number;
  code: string;
  detail: string;
  requestId?: string | null;
  retryAfter?: number;
  [key: string]: unknown;
}

export interface ErrorDetails {
  status: number;
  code: string;
  requestId: string | null;
  retryAfter: number | null;
}

function retryAfterOf(error: unknown): number | null {
  if (error && typeof error === "object" && "retryAfter" in error) {
    const value = (error as { retryAfter?: unknown }).retryAfter;
    if (typeof value === "number" && Number.isFinite(value)) return value;
  }
  return null;
}

/**
 * Maps any thrown value (an SDK error instance, a plain `{status, code}`
 * object, or something unknown) to a stable `{status, code, requestId,
 * retryAfter}` tuple. Shared by `apiErrorResponse` (route handlers, which turn
 * this into a problem+json body) and server pages that render `ErrorState`
 * directly instead of returning JSON — see ROADMAP.md P0-02.
 */
export function describeError(error: unknown, fallbackStatus = 500): ErrorDetails {
  if (error instanceof ActosAPIError) {
    return {
      status: error.status,
      code: String(error.code || "INTERNAL"),
      requestId: error.requestId || null,
      retryAfter: retryAfterOf(error),
    };
  }
  if (error instanceof APITimeoutError) {
    return { status: 408, code: "TIMEOUT_ERROR", requestId: null, retryAfter: null };
  }
  if (error instanceof APIConnectionError || error instanceof ActosTransportError) {
    return { status: 503, code: "NETWORK_ERROR", requestId: null, retryAfter: null };
  }
  if (error && typeof error === "object") {
    const candidate = error as { status?: number; code?: string; requestId?: string };
    return {
      status: typeof candidate.status === "number" ? candidate.status : fallbackStatus,
      code: typeof candidate.code === "string" ? candidate.code : "INTERNAL",
      requestId: typeof candidate.requestId === "string" ? candidate.requestId : null,
      retryAfter: retryAfterOf(error),
    };
  }
  return { status: fallbackStatus, code: "INTERNAL", requestId: null, retryAfter: null };
}

export interface ProblemFieldError {
  field: string;
  reason: string;
  invalidChars: string[];
}

/**
 * The field-level `errors` array of a validation problem, from the API's raw
 * body or from a plain object. Only the machine-readable parts are passed on.
 */
function fieldErrorsOf(error: unknown): ProblemFieldError[] {
  if (!error || typeof error !== "object") return [];
  const source = error as { errors?: unknown; rawBody?: { errors?: unknown } | null };
  const errors = source.rawBody?.errors ?? source.errors;
  if (!Array.isArray(errors)) return [];
  return errors.flatMap((item) => {
    if (typeof item?.field !== "string" || typeof item?.reason !== "string") return [];
    const chars: unknown = item.invalid_chars ?? item.invalidChars;
    return [
      {
        field: item.field,
        reason: item.reason,
        invalidChars: Array.isArray(chars)
          ? chars.filter((char): char is string => typeof char === "string")
          : [],
      },
    ];
  });
}

/**
 * Standard RFC 9457 Problem Details -> JSON error response generator for route handlers.
 * Guarantees strict Cache-Control: private headers to prevent sensitive data caching.
 */
export function apiErrorResponse(
  error: unknown,
  options?: {
    locale?: Locale;
    status?: number;
    fallbackMessage?: string;
  },
): NextResponse<ProblemDetails> {
  const locale = options?.locale || DEFAULT_LOCALE;

  const { status, code, requestId, retryAfter } = describeError(error, options?.status || 500);

  // Plan §8: detail is converted to localized message; never blindly trust raw detail.
  // A 429 is the one case where the message carries live data: the seconds the
  // caller must wait, so every surface that shows `detail` shows the same
  // "slow down" wording without duplicating the logic.
  const isRateLimited = code === "RATE_LIMITED" || status === 429;
  const detail = isRateLimited
    ? rateLimitMessage(retryAfter, locale)
    : mapErrorCodeToMessage(code, locale) ||
      options?.fallbackMessage ||
      "An unexpected error occurred.";

  const fieldErrors = fieldErrorsOf(error);

  const problem: ProblemDetails = {
    type: `https://actos.dev/errors/${code.toLowerCase().replaceAll("_", "-")}`,
    title: code,
    status,
    code,
    detail,
    ...(requestId ? { requestId } : {}),
    ...(retryAfter !== null ? { retryAfter } : {}),
    ...(fieldErrors.length > 0 ? { errors: fieldErrors } : {}),
  };

  return NextResponse.json(problem, {
    status,
    headers: {
      "Cache-Control": "private, no-cache, no-store, must-revalidate",
      "Content-Type": "application/problem+json",
      ...(retryAfter !== null ? { "Retry-After": String(retryAfter) } : {}),
    },
  });
}
