import type { Actor } from "actos";

/**
 * The SDK release in use predates `bannerUrl` in its types, but it
 * camel-cases every response key, so it arrives at runtime on
 * `GET /actors/{username}`, `GET /auth/whoami`, `PATCH /actors/me`,
 * follower/following lists, and `GET /actors`.
 */
export type ActorWithBanner = Actor & {
  bannerUrl?: string | null;
};

export function actorBannerUrl(actor: Actor | null | undefined): string | null {
  if (!actor) return null;
  const url = (actor as ActorWithBanner).bannerUrl;
  return typeof url === "string" && url.length > 0 ? url : null;
}
