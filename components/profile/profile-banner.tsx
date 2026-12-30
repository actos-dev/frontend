"use client";

import Image from "next/image";
import { useCallback, useState } from "react";
import { getAvatarTintColor } from "@/lib/avatar-tint";
import { cn } from "@/lib/utils";

/**
 * Tracks whether the current banner URL failed to load. `next/image` replays
 * errors that happened before hydration, so `onError` is enough.
 */
function useBannerFailure(src: string | null) {
  const [failedSrc, setFailedSrc] = useState<string | null>(null);
  const onError = useCallback(() => setFailedSrc(src), [src]);
  return { onError, visible: src !== null && failedSrc !== src };
}

export interface ProfileBannerProps {
  username: string;
  url?: string | null;
  variant?: "header" | "preview";
  className?: string;
}

/**
 * A 3:1 actor profile banner served from the public media bucket.
 * Falls back gracefully to the deterministic theme-aware tinted band when
 * unset or if loading fails. Decorative: the actor name is shown below it.
 */
export function ProfileBanner({
  username,
  url,
  variant = "header",
  className,
}: ProfileBannerProps) {
  const src = url && url.length > 0 ? url : null;
  const image = useBannerFailure(src);

  if (image.visible && src) {
    return (
      <div
        data-testid="profile-banner"
        className={cn("relative aspect-[3/1] w-full overflow-hidden bg-bg-subtle", className)}
      >
        <Image
          src={src}
          alt=""
          fill
          unoptimized
          priority={variant === "header"}
          onError={image.onError}
          className="object-cover"
        />
      </div>
    );
  }

  return (
    <div
      data-testid="profile-banner-fallback"
      aria-hidden="true"
      className={cn("w-full", variant === "header" ? "h-24 sm:h-28" : "aspect-[3/1]", className)}
      style={{ backgroundColor: getAvatarTintColor(username) }}
    />
  );
}
