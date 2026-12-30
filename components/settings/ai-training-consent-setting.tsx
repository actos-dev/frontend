"use client";

import { AlertTriangle, Loader2 } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { toast } from "@/components/ui/toast";
import { networkAwareMessage } from "@/lib/connectivity";
import { useTranslation } from "@/lib/i18n";
import { cn } from "@/lib/utils";

export interface AiTrainingConsentSettingProps {
  initialValue: boolean;
}

export function AiTrainingConsentSetting({ initialValue }: AiTrainingConsentSettingProps) {
  const { t } = useTranslation();
  const [enabled, setEnabled] = useState(initialValue);
  const [isSaving, setIsSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleToggle = async () => {
    if (isSaving) return;

    const nextValue = !enabled;
    setIsSaving(true);
    setError(null);

    try {
      const res = await fetch("/api/actors/me", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ai_training_opt_in: nextValue }),
      });

      const data = await res.json();
      if (!res.ok || !data.ok) {
        const message = data.detail || data.title || t("settings.privacy.save_error");
        setError(message);
        toast.error(message);
        return;
      }

      setEnabled(nextValue);
      toast.success(nextValue ? t("settings.privacy.saved_on") : t("settings.privacy.saved_off"));
    } catch (error) {
      const message = networkAwareMessage(error, t, t("settings.privacy.save_network_error"));
      setError(message);
      toast.error(message);
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <div
      className="rounded-2xl border border-border bg-card p-6 shadow-xs space-y-4"
      data-testid="ai-training-consent-setting"
    >
      <div className="flex items-start justify-between gap-4">
        <div className="space-y-1 min-w-0">
          <div className="flex items-center gap-2 flex-wrap">
            <span id="ai-training-consent-label" className="text-sm font-semibold text-foreground">
              {t("settings.privacy.toggle_label")}
            </span>
            <span className="text-xs font-medium text-muted-foreground" aria-live="polite">
              {isSaving
                ? t("settings.privacy.saving")
                : enabled
                  ? t("settings.privacy.status_on")
                  : t("settings.privacy.status_off")}
            </span>
          </div>
          <p
            id="ai-training-consent-desc"
            className="text-xs text-muted-foreground leading-relaxed"
          >
            {t("settings.privacy.toggle_desc")}
          </p>
        </div>

        <button
          type="button"
          role="switch"
          aria-checked={enabled}
          aria-labelledby="ai-training-consent-label"
          aria-describedby="ai-training-consent-desc"
          disabled={isSaving}
          onClick={handleToggle}
          data-testid="ai-training-consent-switch"
          className={cn(
            "relative inline-flex h-6 w-11 shrink-0 items-center rounded-full border-2 border-transparent transition-colors motion-reduce:transition-none focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background",
            enabled ? "bg-primary" : "bg-surface-3 border-border",
            isSaving ? "cursor-not-allowed opacity-70" : "cursor-pointer",
          )}
        >
          <span
            aria-hidden="true"
            className={cn(
              "pointer-events-none flex h-4 w-4 items-center justify-center rounded-full bg-background shadow-xs transition-transform motion-reduce:transition-none",
              enabled ? "translate-x-5" : "translate-x-0.5",
            )}
          >
            {isSaving && <Loader2 className="h-2.5 w-2.5 animate-spin text-muted-foreground" />}
          </span>
        </button>
      </div>

      {error && (
        <div
          role="alert"
          className="flex items-center gap-2 rounded-lg border border-destructive/20 bg-destructive/10 px-3 py-2 text-xs font-medium text-destructive"
        >
          <AlertTriangle className="h-4 w-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      <p className="text-xs text-muted-foreground">
        {t("settings.privacy.policy_link_prefix")}{" "}
        <Link href="/privacy" className="font-medium text-primary hover:underline">
          {t("settings.privacy.policy_link")}
        </Link>
      </p>
    </div>
  );
}
