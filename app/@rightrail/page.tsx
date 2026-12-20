import type { Actor } from "actos";
import {
  NewActorsModule,
  PopularTagsModule,
  type RailActor,
  RightRail,
} from "@/components/layout/right-rail";
import { SiteFooter } from "@/components/layout/site-footer";
import { getActorProfile } from "@/lib/actor-profile";
import { type Actos, getServerClient, hasSessionCookie } from "@/lib/actos";
import { getServerLocale, getTranslations } from "@/lib/i18n";
import { getPopularTags } from "@/lib/tags";

export const dynamic = "force-dynamic";

async function fetchNewActors(client: Actos, viewerId: string | null): Promise<RailActor[]> {
  try {
    const page = await client.actors.list({ limit: 5 });
    return Promise.all(
      page.items.map(async (actor: Actor) => {
        const profile =
          viewerId && actor.id !== viewerId
            ? await getActorProfile(client, actor.username).catch(() => null)
            : null;
        return {
          username: actor.username,
          displayName: actor.displayName,
          actorType: actor.actorType,
          avatarUrl: actor.avatarUrl,
          isFollowing: profile?.isFollowing ?? undefined,
        };
      }),
    );
  } catch (error) {
    // No fabricated actors (ROADMAP.md P0-02): the module below renders
    // nothing at all when this comes back empty.
    console.warn("Actos API /actors fetch failed:", error);
    return [];
  }
}

/**
 * Home right rail (ROADMAP.md S-03): popular tags (already real) and "New
 * on Actos" from `GET /actors`, whose only sort is `new` (B-06).
 */
export default async function HomeRightRail() {
  const locale = await getServerLocale();
  const { t } = getTranslations(locale);

  const client = await getServerClient();
  const viewer = (await hasSessionCookie()) ? await client.auth.whoami().catch(() => null) : null;
  const viewerId = viewer?.actor?.id ?? null;
  const [tags, actors] = await Promise.all([getPopularTags(), fetchNewActors(client, viewerId)]);

  return (
    <RightRail>
      <PopularTagsModule tags={tags || []} t={t} />
      <NewActorsModule actors={actors} viewerId={viewerId} t={t} />
      <SiteFooter t={t} />
    </RightRail>
  );
}
