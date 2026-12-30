"use client";

import { WifiOff } from "lucide-react";
import { useState } from "react";
import { checkConnectivity, useIsOffline, useOnReconnect } from "@/lib/connectivity";
import { useTranslation } from "@/lib/i18n";

/** Slim, non-blocking notice shown while the server cannot be reached. */
export function OfflineBanner() {
  const { t } = useTranslation();
  const offline = useIsOffline();
  const [restored, setRestored] = useState(false);
  useOnReconnect(() => setRestored(true));

  return (
    // The live region stays mounted so that screen readers announce its changes.
    <div
      role="status"
      aria-live="polite"
      className="pointer-events-none fixed inset-x-0 bottom-20 z-40 flex justify-center px-4 md:bottom-4"
    >
      {offline ? (
        <div
          data-testid="offline-banner"
          className="pointer-events-auto flex items-center gap-2 rounded-full border border-border bg-bg py-1.5 pl-4 pr-2 text-xs text-fg shadow-md"
        >
          <WifiOff className="h-3.5 w-3.5 shrink-0 text-fg-muted" aria-hidden="true" />
          <span>{t("offline.banner")}</span>
          <button
            type="button"
            onClick={() => void checkConnectivity()}
            className="cursor-pointer rounded-full px-2 py-0.5 font-semibold text-accent-text hover:bg-surface-2"
          >
            {t("offline.retry")}
          </button>
        </div>
      ) : restored ? (
        <span className="sr-only">{t("offline.restored")}</span>
      ) : null}
    </div>
  );
}
