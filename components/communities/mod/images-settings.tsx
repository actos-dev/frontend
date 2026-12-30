"use client";

import { Loader2, Trash2, Upload } from "lucide-react";
import { useRouter } from "next/navigation";
import { useRef, useState } from "react";
import { CommunityBanner, CommunityIcon } from "@/components/communities/community-images";
import { Button } from "@/components/ui/button";
import { ImageCropDialog } from "@/components/ui/image-crop-dialog";
import { toast } from "@/components/ui/toast";
import {
  COMMUNITY_IMAGE_SIZES,
  type CommunityImageKind,
  IMAGE_UPLOAD_TYPES,
} from "@/lib/backend-limits";
import { networkAwareMessage } from "@/lib/connectivity";
import { mapErrorCodeToMessage } from "@/lib/error-codes";
import { useTranslation } from "@/lib/i18n";

export interface ImagesSettingsProps {
  communityName: string;
  iconUrl: string | null;
  bannerUrl: string | null;
}

/** Upload, replace and remove the icon and banner. Changes apply at once. */
export function ImagesSettings({ communityName, iconUrl, bannerUrl }: ImagesSettingsProps) {
  const { t } = useTranslation();

  return (
    <section className="space-y-5 border-t border-border pt-5" data-testid="images-settings">
      <h3 className="text-xs font-semibold uppercase tracking-wider text-fg-subtle">
        {t("communities.mod.settings.images_title")}
      </h3>
      <ImageField communityName={communityName} kind="icon" initialUrl={iconUrl} />
      <ImageField communityName={communityName} kind="banner" initialUrl={bannerUrl} />
    </section>
  );
}

function ImageField({
  communityName,
  kind,
  initialUrl,
}: {
  communityName: string;
  kind: CommunityImageKind;
  initialUrl: string | null;
}) {
  const { t, locale } = useTranslation();
  const router = useRouter();
  const inputRef = useRef<HTMLInputElement>(null);
  const [url, setUrl] = useState(initialUrl);
  const [file, setFile] = useState<File | null>(null);
  const [busy, setBusy] = useState<"upload" | "remove" | null>(null);
  const endpoint = `/api/communities/${encodeURIComponent(communityName)}/${kind}`;
  const label = t(`communities.mod.settings.${kind}_label`);

  const failureMessage = (status: number, code: string | undefined, fallback: string) => {
    if (status === 413) return t("communities.mod.settings.image_too_large");
    return code ? mapErrorCodeToMessage(code, locale) : fallback;
  };

  const pick = (event: React.ChangeEvent<HTMLInputElement>) => {
    const picked = event.target.files?.[0];
    event.target.value = "";
    if (!picked) return;
    if (!IMAGE_UPLOAD_TYPES.includes(picked.type)) {
      toast.error(t("communities.mod.settings.image_invalid_type"));
      return;
    }
    setFile(picked);
  };

  const upload = async (blob: Blob) => {
    setBusy("upload");
    const fallback = t("communities.mod.settings.image_upload_failed");
    try {
      const form = new FormData();
      form.append("file", blob, `${kind}.${blob.type === "image/png" ? "png" : "webp"}`);
      const res = await fetch(endpoint, { method: "POST", body: form });
      const data = await res.json().catch(() => null);
      if (!res.ok || !data?.ok) {
        toast.error(failureMessage(res.status, data?.code, fallback));
        return;
      }
      setUrl(data.url);
      setFile(null);
      toast.success(t("communities.mod.settings.image_saved"));
      router.refresh();
    } catch (error) {
      toast.error(networkAwareMessage(error, t, fallback));
    } finally {
      setBusy(null);
    }
  };

  const remove = async () => {
    setBusy("remove");
    const fallback = t("communities.mod.settings.image_remove_failed");
    try {
      const res = await fetch(endpoint, { method: "DELETE" });
      if (!res.ok) {
        const data = await res.json().catch(() => null);
        toast.error(failureMessage(res.status, data?.code, fallback));
        return;
      }
      setUrl(null);
      toast.success(t("communities.mod.settings.image_removed"));
      router.refresh();
    } catch (error) {
      toast.error(networkAwareMessage(error, t, fallback));
    } finally {
      setBusy(null);
    }
  };

  return (
    <div className="space-y-2" data-testid={`image-field-${kind}`}>
      <p className="text-xs font-medium text-fg">{label}</p>
      <p className="text-xs text-fg-muted">{t(`communities.mod.settings.${kind}_hint`)}</p>

      {kind === "icon" ? (
        <CommunityIcon name={communityName} url={url} size={64} />
      ) : url ? (
        <div className="max-w-md overflow-hidden rounded-md">
          <CommunityBanner name={communityName} url={url} />
        </div>
      ) : (
        <p className="text-xs text-fg-subtle">{t("communities.mod.settings.banner_empty")}</p>
      )}

      <input
        ref={inputRef}
        type="file"
        accept={IMAGE_UPLOAD_TYPES.join(",")}
        data-testid={`image-input-${kind}`}
        className="sr-only"
        tabIndex={-1}
        aria-hidden="true"
        onChange={pick}
      />
      <div className="flex flex-wrap gap-2">
        <Button
          type="button"
          variant="secondary"
          size="sm"
          disabled={busy !== null}
          aria-label={`${label}: ${t("communities.mod.settings.image_upload")}`}
          onClick={() => inputRef.current?.click()}
        >
          <Upload aria-hidden="true" />
          <span>{t("communities.mod.settings.image_upload")}</span>
        </Button>
        {url ? (
          <Button
            type="button"
            variant="ghost"
            size="sm"
            data-testid={`image-remove-${kind}`}
            disabled={busy !== null}
            aria-label={`${label}: ${t("communities.mod.settings.image_remove")}`}
            onClick={remove}
          >
            {busy === "remove" ? (
              <Loader2 className="animate-spin" aria-hidden="true" />
            ) : (
              <Trash2 aria-hidden="true" />
            )}
            <span>{t("communities.mod.settings.image_remove")}</span>
          </Button>
        ) : null}
      </div>

      <ImageCropDialog
        file={file}
        output={COMMUNITY_IMAGE_SIZES[kind]}
        title={t(`communities.mod.settings.${kind}_crop_title`)}
        busy={busy === "upload"}
        onCancel={() => setFile(null)}
        onConfirm={upload}
      />
    </div>
  );
}
