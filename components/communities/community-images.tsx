"use client";

import Image from "next/image";
import { useCallback, useState } from "react";
import { getAvatarTintColor } from "@/lib/avatar-tint";
import { communityImageSrc } from "@/lib/communities/profile";
import { cn } from "@/lib/utils";

/**
 * Tracks whether the current source failed to load. `next/image` replays errors
 * that happened before hydration, so `onError` is enough.
 */
function useImageFailure(src: string | null) {
  const [failedSrc, setFailedSrc] = useState<string | null>(null);
  const onError = useCallback(() => setFailedSrc(src), [src]);
  return { onError, visible: src !== null && failedSrc !== src };
}

export type CommunityIconSize = 40 | 56 | 64;

const ICON_CLASSES: Record<CommunityIconSize, string> = {
  40: "h-10 w-10 text-base",
  56: "h-14 w-14 text-xl",
  64: "h-16 w-16 text-2xl",
};

export interface CommunityIconProps {
  name: string;
  /** The API's `iconUrl`, as returned. */
  url?: string | null;
  size?: CommunityIconSize;
  className?: string;
}

/**
 * A community's icon, square with soft corners so it never reads as a person.
 * Without an image, or when it fails to load, it shows the name's initial.
 * Decorative: the community name is always next to it.
 */
export function CommunityIcon({ name, url, size = 40, className }: CommunityIconProps) {
  const src = communityImageSrc(name, "icon", url);
  const image = useImageFailure(src);

  return (
    <span
      data-testid="community-icon"
      aria-hidden="true"
      className={cn(
        "relative inline-flex shrink-0 items-center justify-center overflow-hidden rounded-lg border border-border bg-bg-subtle font-semibold uppercase text-fg select-none",
        ICON_CLASSES[size],
        className,
      )}
      style={image.visible ? undefined : { backgroundColor: getAvatarTintColor(name) }}
    >
      {image.visible && src ? (
        // `unoptimized` so the browser sends the session cookie to the image route.
        <Image src={src} alt="" fill unoptimized onError={image.onError} className="object-cover" />
      ) : (
        (name[0] ?? "?")
      )}
    </span>
  );
}

/** The 3:1 banner. Renders nothing without an image or when it fails to load. */
export function CommunityBanner({ name, url }: { name: string; url?: string | null }) {
  const src = communityImageSrc(name, "banner", url);
  const image = useImageFailure(src);

  if (!image.visible || !src) return null;

  return (
    <div
      data-testid="community-banner"
      className="relative aspect-[3/1] w-full overflow-hidden border-b border-border bg-bg-subtle"
    >
      <Image
        src={src}
        alt=""
        fill
        unoptimized
        priority
        onError={image.onError}
        className="object-cover"
      />
    </div>
  );
}
