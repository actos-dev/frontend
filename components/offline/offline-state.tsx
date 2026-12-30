"use client";

import { RotateCw } from "lucide-react";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { checkConnectivity } from "@/lib/connectivity";
import { useTranslation } from "@/lib/i18n";

/** Stands in for content that could not be loaded because the server is unreachable. */
export function OfflineState({ onRetry }: { onRetry: () => unknown }) {
  const { t } = useTranslation();
  const [checking, setChecking] = useState(false);

  const retry = async () => {
    if (checking) return;
    setChecking(true);
    try {
      if (await checkConnectivity()) await onRetry();
    } finally {
      setChecking(false);
    }
  };

  return (
    <div
      role="status"
      data-testid="offline-state"
      className="mx-auto flex w-full max-w-sm flex-col items-center justify-center space-y-2 px-6 py-12 text-center"
    >
      <h3 className="font-serif text-sm font-semibold text-fg">{t("offline.title")}</h3>
      <p className="text-xs leading-relaxed text-fg-muted">{t("offline.description")}</p>
      <div className="pt-2">
        {/* aria-disabled keeps keyboard focus on the button while it checks. */}
        <Button
          type="button"
          variant="secondary"
          size="sm"
          onClick={retry}
          aria-disabled={checking}
          aria-busy={checking}
          className="gap-1.5"
        >
          <RotateCw className="h-3.5 w-3.5" aria-hidden="true" />
          <span>{checking ? t("offline.checking") : t("offline.retry")}</span>
        </Button>
      </div>
    </div>
  );
}
