import { Actos } from "actos";
import { cookies, headers as requestHeaders } from "next/headers";
import { version } from "@/package.json";

export const ACTOS_TOKEN_COOKIE = "actos_token";

export function getActosApiUrl(): string {
  return process.env.ACTOS_API_URL || "http://127.0.0.1:3100";
}

/**
 * Names this app to the backend. It then leaves counting opened posts to the
 * browser (`lib/views.ts`) instead of counting every server-side render.
 */
export const CLIENT_HEADERS = { "X-Actos-Client": `web/${version}` };

const identifiedFetch: typeof fetch = (input, init) => {
  const headers = new Headers(init?.headers);
  for (const [name, value] of Object.entries(CLIENT_HEADERS)) headers.set(name, value);
  return fetch(input, { ...init, headers });
};

/**
 * The visitor's address and browser, as they arrived from the proxy. The backend
 * tells signed-out visitors apart by them and would otherwise see them all as
 * this server.
 */
export async function visitorHeaders(): Promise<Record<string, string>> {
  const forwarded: Record<string, string> = {};
  try {
    const incoming = await requestHeaders();
    for (const name of ["x-forwarded-for", "user-agent"]) {
      const value = incoming.get(name);
      if (value) forwarded[name] = value;
    }
  } catch {
    // headers() can throw outside of a request context (e.g. static gen or test)
  }
  return forwarded;
}

/**
 * Server-only Actos SDK client factory.
 *
 * Reads `actos_token` from request cookies.
 * - If a token exists: instantiates an authenticated Actos client with apiKey.
 * - If no token exists: instantiates an anonymous Actos client for public reads.
 *
 * `forwardVisitor` is for reads the backend attributes to a person, such as a
 * community page view counted towards its online count.
 *
 * Browser code never talks to the Rust API directly; all communications
 * flow through Next.js server components / route handlers via this client.
 */
export async function getServerClient(
  apiKeyOverride?: string,
  options: { forwardVisitor?: boolean } = {},
): Promise<Actos> {
  const baseUrl = getActosApiUrl();
  const visitor = options.forwardVisitor ? await visitorHeaders() : null;
  const clientFetch: typeof fetch = visitor
    ? (input, init) => {
        const headers = new Headers(init?.headers);
        for (const [name, value] of Object.entries(visitor)) headers.set(name, value);
        return identifiedFetch(input, { ...init, headers });
      }
    : identifiedFetch;

  if (apiKeyOverride) {
    return new Actos({ apiKey: apiKeyOverride, baseUrl, fetch: clientFetch });
  }

  let token: string | undefined;
  try {
    const cookieStore = await cookies();
    token = cookieStore.get(ACTOS_TOKEN_COOKIE)?.value;
  } catch {
    // cookies() can throw if called outside of request context (e.g. static gen or test)
  }

  if (token) {
    return new Actos({ apiKey: token, baseUrl, fetch: clientFetch });
  }

  return new Actos({ baseUrl, fetch: clientFetch });
}

/**
 * Explicitly instantiates an anonymous Actos client for public read-only requests.
 */
export function getAnonymousClient(): Actos {
  return new Actos({ baseUrl: getActosApiUrl(), fetch: identifiedFetch });
}

/**
 * Cheap, cookie-only check for whether the current request carries a
 * session token, without making a network round-trip to `whoami`.
 *
 * Used by server pages to decide whether it's worth fetching the viewer's
 * vote map at all (ROADMAP.md P0-06) — an anonymous request would just get
 * a 401 from `/me/votes` and waste the round-trip.
 */
export async function hasSessionCookie(): Promise<boolean> {
  try {
    const cookieStore = await cookies();
    return Boolean(cookieStore.get(ACTOS_TOKEN_COOKIE)?.value);
  } catch {
    // cookies() can throw outside of request context (e.g. static gen or test)
    return false;
  }
}

export { Actos };
