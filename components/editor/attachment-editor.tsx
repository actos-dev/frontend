"use client";

import type { Attachment } from "actos";
import { RotateCcw, X } from "lucide-react";
import Image from "next/image";
import { ImageUploader } from "@/components/editor/image-uploader";
import { MAX_ATTACHMENTS } from "@/lib/backend-limits";
import { useTranslation } from "@/lib/i18n";
import { cn } from "@/lib/utils";

export interface AttachmentEditorProps {
  /** The images the post or comment already has. */
  existing: Attachment[];
  /** Existing images marked to be removed when the edit is saved. */
  removedIds: string[];
  onRemovedIdsChange: (ids: string[]) => void;
  /** New images to be added when the edit is saved. */
  files: File[];
  onFilesChange: (files: File[]) => void;
  contentLabel: string;
  disabled?: boolean;
}

/**
 * Image changes of an edit. Nothing is sent until the edit is saved, so a
 * marked image can always be restored, as long as a slot is free for it.
 */
export function AttachmentEditor({
  existing,
  removedIds,
  onRemovedIdsChange,
  files,
  onFilesChange,
  contentLabel,
  disabled = false,
}: AttachmentEditorProps) {
  const { t } = useTranslation();
  const keptCount = existing.filter((att) => !removedIds.includes(att.id)).length;
  const removedCount = existing.length - keptCount;
  const slotsForNew = Math.max(0, MAX_ATTACHMENTS - keptCount);
  const isFull = keptCount + files.length >= MAX_ATTACHMENTS;

  return (
    <div data-testid="attachment-editor" className="w-full space-y-2">
      {existing.length > 0 && (
        <ul className="flex flex-wrap gap-2" aria-label={t("editor.attachments_current")}>
          {existing.map((att, index) => {
            const removed = removedIds.includes(att.id);
            const label = t(removed ? "editor.attachment_restore" : "editor.attachment_remove", {
              number: index + 1,
            });
            return (
              <li
                key={att.id}
                data-testid="existing-attachment"
                data-removed={removed}
                className={cn(
                  "relative w-20 h-20 shrink-0 overflow-hidden rounded-lg border bg-surface-2",
                  removed ? "border-destructive border-dashed" : "border-border",
                )}
              >
                <Image
                  src={att.url || att.thumbnailUrl}
                  alt=""
                  fill
                  sizes="80px"
                  className={cn("object-cover", removed && "opacity-30")}
                />
                {/* One button for both states, so keyboard focus stays put. */}
                <button
                  type="button"
                  onClick={() =>
                    onRemovedIdsChange(
                      removed ? removedIds.filter((id) => id !== att.id) : [...removedIds, att.id],
                    )
                  }
                  disabled={disabled || (removed && isFull)}
                  aria-label={label}
                  title={label}
                  className={cn(
                    "absolute rounded-full bg-background/90 text-foreground transition-colors cursor-pointer disabled:cursor-not-allowed disabled:opacity-60",
                    removed
                      ? "inset-x-1 bottom-1 flex min-h-6 items-center justify-center gap-1 text-[11px] font-medium"
                      : "top-0.5 right-0.5 p-1.5 hover:bg-destructive hover:text-destructive-foreground",
                  )}
                >
                  {removed ? (
                    <>
                      <RotateCcw className="w-3 h-3" />
                      <span>{t("editor.attachment_undo")}</span>
                    </>
                  ) : (
                    <X className="w-3 h-3" />
                  )}
                </button>
              </li>
            );
          })}
        </ul>
      )}

      {removedCount > 0 && (
        <p role="status" className="text-xs text-muted-foreground">
          {t("editor.attachments_marked", { count: removedCount })}
          {isFull && ` ${t("editor.attachment_restore_blocked")}`}
        </p>
      )}

      <ImageUploader
        files={files}
        onFilesChange={onFilesChange}
        maxFiles={slotsForNew}
        contentLabel={contentLabel}
        quotaNote={t("editor.image_slots_left", { count: slotsForNew - files.length })}
        disabled={disabled}
      />

      {isFull && files.length === 0 && removedCount === 0 && (
        <p className="text-xs text-muted-foreground">
          {t("editor.attachments_full", { count: MAX_ATTACHMENTS })}
        </p>
      )}
    </div>
  );
}
