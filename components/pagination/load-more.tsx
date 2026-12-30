"use client";

import { Loader2 } from "lucide-react";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { toast } from "@/components/ui/toast";
import { isNetworkError, useIsOffline } from "@/lib/connectivity";
import { useTranslation } from "@/lib/i18n";
import { syncCursorToUrl } from "@/lib/pagination";
import { cn } from "@/lib/utils";

export interface LoadMoreProps {
  nextCursor?: string | null;
  hasMore?: boolean;
  onLoadMore?: (cursor: string) => Promise<void> | void;
  isLoading?: boolean;
  syncUrl?: boolean;
  label?: string;
  loadingLabel?: string;
  endMessage?: string | null;
  className?: string;
}

export function LoadMore({
  nextCursor,
  hasMore,
  onLoadMore,
  isLoading: propLoading = false,
  syncUrl = true,
  label,
  loadingLabel,
  endMessage = null,
  className,
}: LoadMoreProps) {
  const { t } = useTranslation();
  const [internalLoading, setInternalLoading] = useState(false);
  const offline = useIsOffline();
  const loading = !offline && (propLoading || internalLoading);

  const canLoadMore = hasMore !== undefined ? hasMore : Boolean(nextCursor);

  if (!canLoadMore && !loading) {
    if (!endMessage) return null;
    return (
      <div className={cn("py-6 text-center text-xs text-muted-foreground", className)}>
        {endMessage}
      </div>
    );
  }

  const handleClick = async () => {
    if (!nextCursor || loading || offline) return;

    if (syncUrl) {
      syncCursorToUrl(nextCursor, "push");
    }

    if (onLoadMore) {
      setInternalLoading(true);
      try {
        await onLoadMore(nextCursor);
      } catch (error) {
        if (!isNetworkError(error)) throw error;
        toast.error(t("offline.action_failed"));
      } finally {
        setInternalLoading(false);
      }
    }
  };

  return (
    <div className={cn("flex flex-col items-center justify-center py-6 w-full", className)}>
      <Button
        type="button"
        variant="outline"
        size="lg"
        onClick={handleClick}
        disabled={loading || offline || !nextCursor}
        className="min-w-[160px] h-10 px-6 font-medium text-xs sm:text-sm rounded-xl border-border bg-card/60 hover:bg-card text-foreground shadow-xs cursor-pointer"
        aria-busy={loading}
      >
        {loading ? (
          <>
            <Loader2 className="w-4 h-4 animate-spin mr-2 text-primary" />
            <span>{loadingLabel ?? t("common.loading")}</span>
          </>
        ) : (
          <span>{offline ? t("offline.waiting") : (label ?? t("common.loadMore"))}</span>
        )}
      </Button>
    </div>
  );
}
