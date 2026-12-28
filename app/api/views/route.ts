import { cookies } from "next/headers";
import { type NextRequest, NextResponse } from "next/server";
import { ACTOS_TOKEN_COOKIE, CLIENT_HEADERS, getActosApiUrl } from "@/lib/actos";

export const dynamic = "force-dynamic";

/**
 * Passes view reports on to the backend, which holds every counting rule.
 *
 * The visitor's address and browser are forwarded as they arrived from the
 * proxy: the backend tells signed-out visitors apart by them, and would
 * otherwise see them all as this server.
 *
 * Always answers `204`. There is nothing a reader could do about a lost view.
 */
export async function POST(req: NextRequest) {
  const headers = new Headers({ "Content-Type": "application/json", ...CLIENT_HEADERS });
  for (const name of ["x-forwarded-for", "user-agent"]) {
    const value = req.headers.get(name);
    if (value) headers.set(name, value);
  }
  const token = (await cookies()).get(ACTOS_TOKEN_COOKIE)?.value;
  if (token) headers.set("Authorization", `Bearer ${token}`);

  try {
    await fetch(`${getActosApiUrl()}/views`, {
      method: "POST",
      headers,
      body: await req.text(),
      cache: "no-store",
      signal: AbortSignal.timeout(5_000),
    });
  } catch {
    // The backend is unreachable; the view is lost.
  }
  return new NextResponse(null, { status: 204 });
}
