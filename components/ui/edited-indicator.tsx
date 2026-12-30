"use client";

import { useTranslation } from "@/lib/i18n";
import { cn } from "@/lib/utils";

export interface EditedIndicatorProps {
  /** RFC 3339 time of the last edit. */
  editedAt: string;
  className?: string;
  "data-testid"?: string;
}

/** The quiet `edited` mark of a post or comment; the tooltip says when. */
export function EditedIndicator({
  editedAt,
  className,
  "data-testid": testId = "edited-badge",
}: EditedIndicatorProps) {
  const { locale, t } = useTranslation();
  const date = new Date(editedAt);
  const fullDate = Number.isNaN(date.getTime())
    ? editedAt
    : date.toLocaleDateString(locale === "tr" ? "tr-TR" : "en-US", {
        year: "numeric",
        month: "long",
        day: "numeric",
        hour: "2-digit",
        minute: "2-digit",
      });

  return (
    <span
      data-testid={testId}
      // Above the stretched card links, so the tooltip can be reached.
      className={cn("relative z-10 italic whitespace-nowrap", className)}
      title={t("postCard.edited_at", { date: fullDate })}
      suppressHydrationWarning
    >
      {t("postCard.edited")}
    </span>
  );
}
