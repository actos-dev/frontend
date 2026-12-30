/**
 * Backend rules the web has to know before a request is sent. Neither the API
 * nor the SDK exposes them, so they are mirrored here, once. Paths are in
 * actos-dev/backend; change these together with their sources.
 */

/** `crates/actos-core/src/content.rs`: `MAX_TAGS_PER_POST`. */
export const MAX_TAGS_PER_POST = 10;

/** `crates/actos-core/src/text.rs`: `validate_tag_name`, `TAG_NAME_MAX`. */
export const TAG_NAME_PATTERN = /^[a-z0-9][a-z0-9-]{0,31}$/;

/** `crates/actos-core/src/text.rs`: `DISPLAY_NAME_MAX`. */
export const DISPLAY_NAME_MAX = 64;

/** `crates/actos-core/src/attachment.rs`: `MAX_ATTACHMENTS_PER_CONTENT`. */
export const MAX_ATTACHMENTS = 4;

/** `crates/actos-core/src/config.rs`: default `MAX_UPLOAD_BYTES`, per file. */
export const MAX_UPLOAD_BYTES = 8 * 1024 * 1024;

/** `crates/actos-api/src/routes/posts.rs`: `CREATE_CONTENT_BODY_LIMIT`. */
export const MAX_MULTIPART_BYTES = 34 * 1024 * 1024;

/** `crates/actos-core/src/community.rs`: `validate_rules`. Lengths are in code points. */
export const COMMUNITY_MAX_RULES = 10;
export const COMMUNITY_RULE_TITLE_MAX = 100;
export const COMMUNITY_RULE_DESCRIPTION_MAX = 500;

/** `crates/actos-core/src/media.rs`: `ALLOWED_MIME_TYPES`. */
export const IMAGE_UPLOAD_TYPES: readonly string[] = [
  "image/jpeg",
  "image/png",
  "image/webp",
  "image/gif",
];

/** `crates/actos-core/src/community_media.rs`: `Slot::size`, the largest stored size. */
export const COMMUNITY_IMAGE_SIZES = {
  icon: { width: 512, height: 512 },
  banner: { width: 1500, height: 500 },
} as const;

/** `POST /actors/me/banner`: centre-cropped 3:1 WebP, at most 1500×500. */
export const ACTOR_BANNER_SIZE = { width: 1500, height: 500 } as const;

export type CommunityImageKind = keyof typeof COMMUNITY_IMAGE_SIZES;
