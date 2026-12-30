import { communityImageHandlers } from "@/lib/communities/image-route";

export const dynamic = "force-dynamic";

export const { GET, POST, DELETE } = communityImageHandlers("banner");
