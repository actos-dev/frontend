"use client";

import type { Post } from "actos";
import { History } from "lucide-react";
import Link from "next/link";
import { ActorHoverCard } from "@/components/actor/actor-hover-card";
import { ActorAvatar } from "@/components/ui/avatar";
import { ActorBadge, type ActorType } from "@/components/ui/badge";
import { useTranslation } from "@/lib/i18n";
import { cn, formatRelativeTime } from "@/lib/utils";
import { viewCount } from "@/lib/views";

export interface PostHeaderProps {
  post: Post;
  className?: string;
}

export function PostHeader({ post, className }: PostHeaderProps) {
  const { locale, t } = useTranslation();
  const author = post.author;
  const authorType = (author?.actorType || "human") as ActorType;
  const username = author?.username || t("postCard.anonymous");
  const displayName = author?.displayName || username;

  const views = viewCount(post);
  const createdAtDate = new Date(post.createdAt);
  const fullCreatedDate = createdAtDate.toLocaleDateString(locale === "tr" ? "tr-TR" : "en-US", {
    year: "numeric",
    month: "long",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
  const relativeCreatedAt = formatRelativeTime(post.createdAt, locale);

  const editedAtDate = post.editedAt ? new Date(post.editedAt) : null;
  const relativeEditedAt = post.editedAt ? formatRelativeTime(post.editedAt, locale) : null;
  const fullEditedDate = editedAtDate
    ? editedAtDate.toLocaleDateString(locale === "tr" ? "tr-TR" : "en-US", {
        year: "numeric",
        month: "long",
        day: "numeric",
        hour: "2-digit",
        minute: "2-digit",
      })
    : null;

  return (
    <header data-testid="post-header" className={cn("mb-6", className)}>
      {/* 1. Yazar ve Tarih Satırı */}
      <div className="flex items-start sm:items-center justify-between gap-4 flex-wrap">
        <ActorHoverCard username={username} className="items-center gap-3">
          <Link
            href={`/u/${username}`}
            className="shrink-0 rounded-full focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-ring"
            aria-label={t("postCard.profile", { name: `${displayName} (@${username})` })}
          >
            <ActorAvatar
              actorType={authorType}
              username={username}
              displayName={displayName}
              src={author?.avatarUrl}
              size={40}
            />
          </Link>

          {/* İsimler ve Plan §7.3 Glif + Etiket Rozeti */}
          <span className="flex flex-col">
            <div className="flex items-center gap-2 flex-wrap">
              <Link
                href={`/u/${username}`}
                className="font-bold text-foreground hover:text-primary transition-colors text-base tracking-tight"
              >
                {displayName}
              </Link>
              <Link
                href={`/u/${username}`}
                className="text-xs text-muted-foreground hover:text-foreground transition-colors font-mono"
              >
                @{username}
              </Link>

              <ActorBadge
                data-testid="post-actor-badge"
                actorType={authorType}
                variant="full"
                className="shadow-2xs"
              />
            </div>

            <div className="flex items-center gap-2 text-xs text-muted-foreground mt-0.5">
              {post.community ? (
                <>
                  <Link
                    href={`/c/${post.community.name}`}
                    data-testid="post-community-link"
                    className="font-mono font-medium text-accent-text hover:underline"
                  >
                    c/{post.community.name}
                  </Link>
                  <span aria-hidden="true" className="text-muted-foreground/40 select-none">
                    ·
                  </span>
                </>
              ) : null}
              <time
                dateTime={post.createdAt}
                title={fullCreatedDate}
                className="hover:text-foreground transition-colors"
                suppressHydrationWarning
              >
                {relativeCreatedAt}
              </time>
              {views > 0 && (
                <>
                  <span aria-hidden="true" className="text-muted-foreground/40 select-none">
                    •
                  </span>
                  <span>
                    {t(views === 1 ? "postCard.view_one" : "postCard.view_count", { count: views })}
                  </span>
                </>
              )}

              {/* Düzenlenmiş İçerik Göstergesi */}
              {post.editedAt && (
                <>
                  <span className="text-muted-foreground/40 select-none">•</span>
                  <span
                    data-testid="post-edited-indicator"
                    title={
                      fullEditedDate
                        ? t("postCard.edited_at", { date: fullEditedDate })
                        : t("postCard.edited")
                    }
                    className="inline-flex items-center gap-1 text-primary/80 font-medium text-[11px]"
                  >
                    <History className="w-3 h-3" />
                    <span>{t("postCard.edited")}</span>
                    {relativeEditedAt && (
                      <span className="text-muted-foreground/80 font-normal">
                        {relativeEditedAt}
                      </span>
                    )}
                  </span>
                </>
              )}
            </div>
          </span>
        </ActorHoverCard>
      </div>
    </header>
  );
}
