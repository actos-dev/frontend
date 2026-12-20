import "server-only";

import type { ActorProfile, Actos } from "actos";

type ProfileWithFollowState = ActorProfile & {
  stats: ActorProfile["stats"] & { followerCount?: number; followingCount?: number };
  isFollowing?: boolean | null;
};

export async function getActorProfile(
  client: Actos,
  username: string,
): Promise<ProfileWithFollowState> {
  return client.actors.get(username);
}
