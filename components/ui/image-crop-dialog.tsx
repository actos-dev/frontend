"use client";

import { Loader2 } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { useTranslation } from "@/lib/i18n";
import {
  type CropView,
  clampView,
  cropRect,
  cropToBlob,
  initialView,
  MAX_ZOOM,
  MIN_ZOOM,
  type Size,
} from "@/lib/images/crop";

export interface ImageCropDialogProps {
  /** The picked file; the dialog is open while this is set. */
  file: File | null;
  /** The exported size at most; its ratio is the ratio of the crop frame. */
  output: Size;
  title: string;
  busy?: boolean;
  onCancel: () => void;
  onConfirm: (blob: Blob) => void;
}

/** Arrow keys move the frame by this share of its size; with Shift, five times that. */
const KEY_PAN_STEP = 0.02;
const KEY_ZOOM_STEP = 0.1;

/**
 * Frames an image to a fixed ratio before upload. Drag or use the arrow keys to
 * move, the slider, wheel, pinch or +/- to zoom.
 */
export function ImageCropDialog({
  file,
  output,
  title,
  busy = false,
  onCancel,
  onConfirm,
}: ImageCropDialogProps) {
  const { t } = useTranslation();
  const aspect = output.width / output.height;

  const [url, setUrl] = useState<string | null>(null);
  const [source, setSource] = useState<Size | null>(null);
  const [view, setView] = useState<CropView>({ zoom: MIN_ZOOM, centerX: 0, centerY: 0 });
  const [failed, setFailed] = useState(false);
  const imageRef = useRef<HTMLImageElement | null>(null);
  const frameRef = useRef<HTMLDivElement | null>(null);
  const pointers = useRef(new Map<number, { x: number; y: number }>());

  useEffect(() => {
    setSource(null);
    setFailed(false);
    pointers.current.clear();
    if (!file) {
      setUrl(null);
      return;
    }
    const next = URL.createObjectURL(file);
    setUrl(next);
    return () => URL.revokeObjectURL(next);
  }, [file]);

  /** `panX`/`panY` move the picture by a share of the frame; `factor` multiplies the zoom. */
  const adjust = useCallback(
    (change: { panX?: number; panY?: number; factor?: number }) => {
      if (!source) return;
      setView((current) => {
        const rect = cropRect(current, source, aspect);
        return clampView(
          {
            zoom: current.zoom * (change.factor ?? 1),
            centerX: current.centerX - (change.panX ?? 0) * rect.width,
            centerY: current.centerY - (change.panY ?? 0) * rect.height,
          },
          source,
          aspect,
        );
      });
    },
    [source, aspect],
  );

  // React's wheel listener is passive, so zooming needs a native one to stop the page scrolling.
  const [frame, setFrame] = useState<HTMLDivElement | null>(null);
  const attachFrame = useCallback((node: HTMLDivElement | null) => {
    frameRef.current = node;
    setFrame(node);
  }, []);
  useEffect(() => {
    if (!frame) return;
    const onWheel = (event: WheelEvent) => {
      event.preventDefault();
      adjust({ factor: Math.exp(-event.deltaY * 0.0015) });
    };
    frame.addEventListener("wheel", onWheel, { passive: false });
    return () => frame.removeEventListener("wheel", onWheel);
  }, [frame, adjust]);

  const handlePointerDown = (event: React.PointerEvent) => {
    event.currentTarget.setPointerCapture?.(event.pointerId);
    pointers.current.set(event.pointerId, { x: event.clientX, y: event.clientY });
  };

  const handlePointerMove = (event: React.PointerEvent) => {
    const previous = pointers.current.get(event.pointerId);
    const box = frameRef.current?.getBoundingClientRect();
    if (!previous || !box?.width || !box.height) return;
    const next = { x: event.clientX, y: event.clientY };
    const other = [...pointers.current.entries()].find(([id]) => id !== event.pointerId)?.[1];
    pointers.current.set(event.pointerId, next);

    if (!other) {
      adjust({
        panX: (next.x - previous.x) / box.width,
        panY: (next.y - previous.y) / box.height,
      });
      return;
    }
    const before = Math.hypot(previous.x - other.x, previous.y - other.y);
    const after = Math.hypot(next.x - other.x, next.y - other.y);
    if (before > 0) adjust({ factor: after / before });
  };

  const releasePointer = (event: React.PointerEvent) => {
    pointers.current.delete(event.pointerId);
  };

  const handleKeyDown = (event: React.KeyboardEvent) => {
    const step = KEY_PAN_STEP * (event.shiftKey ? 5 : 1);
    const changes: Record<string, Parameters<typeof adjust>[0]> = {
      // Arrows move the frame over the picture, so the picture moves the other way.
      ArrowLeft: { panX: step },
      ArrowRight: { panX: -step },
      ArrowUp: { panY: step },
      ArrowDown: { panY: -step },
      "+": { factor: 1 + KEY_ZOOM_STEP },
      "=": { factor: 1 + KEY_ZOOM_STEP },
      "-": { factor: 1 / (1 + KEY_ZOOM_STEP) },
    };
    const change = changes[event.key];
    if (!change) return;
    event.preventDefault();
    adjust(change);
  };

  const confirm = async () => {
    if (!source || !imageRef.current) return;
    try {
      onConfirm(await cropToBlob(imageRef.current, cropRect(view, source, aspect), output));
    } catch {
      setFailed(true);
    }
  };

  const rect = source ? cropRect(view, source, aspect) : null;

  return (
    <Dialog
      open={file !== null}
      onOpenChange={(open) => {
        if (!open && !busy) onCancel();
      }}
    >
      <DialogContent
        data-testid="image-crop-dialog"
        closeLabel={t("common.close")}
        className="max-h-[90dvh] w-[calc(100vw-2rem)] overflow-y-auto"
      >
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
          <DialogDescription>{t("imageCrop.instructions")}</DialogDescription>
        </DialogHeader>

        {failed ? (
          <p role="alert" data-testid="image-crop-error" className="text-sm text-danger">
            {t("imageCrop.read_error")}
          </p>
        ) : (
          // biome-ignore lint/a11y/useSemanticElements: a focusable pan and zoom surface, not a fieldset
          <div
            ref={attachFrame}
            role="group"
            // biome-ignore lint/a11y/noNoninteractiveTabindex: the frame is moved with the arrow keys
            tabIndex={0}
            aria-label={t("imageCrop.frame_label")}
            data-testid="image-crop-frame"
            onPointerDown={handlePointerDown}
            onPointerMove={handlePointerMove}
            onPointerUp={releasePointer}
            onPointerCancel={releasePointer}
            onKeyDown={handleKeyDown}
            className="relative mx-auto w-full cursor-move touch-none overflow-hidden rounded-md border border-border-strong bg-bg-subtle focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
            style={{ aspectRatio: aspect, maxWidth: aspect === 1 ? "18rem" : undefined }}
          >
            {url ? (
              // biome-ignore lint/performance/noImgElement: a local blob: preview, nothing to optimize
              <img
                ref={imageRef}
                src={url}
                alt=""
                draggable={false}
                data-testid="image-crop-source"
                onError={() => setFailed(true)}
                onLoad={(event) => {
                  const { naturalWidth: width, naturalHeight: height } = event.currentTarget;
                  if (!width || !height) {
                    setFailed(true);
                    return;
                  }
                  setSource({ width, height });
                  setView(initialView({ width, height }));
                }}
                className="pointer-events-none absolute max-w-none select-none"
                style={
                  rect && source
                    ? {
                        width: `${(source.width / rect.width) * 100}%`,
                        left: `${(-rect.x / rect.width) * 100}%`,
                        top: `${(-rect.y / rect.height) * 100}%`,
                      }
                    : { visibility: "hidden" }
                }
              />
            ) : null}
          </div>
        )}

        <label className="flex items-center gap-3 text-xs text-fg-muted">
          <span>{t("imageCrop.zoom")}</span>
          <input
            type="range"
            data-testid="image-crop-zoom"
            min={MIN_ZOOM}
            max={MAX_ZOOM}
            step={0.01}
            value={view.zoom}
            disabled={!source || failed}
            onChange={(event) => adjust({ factor: Number(event.target.value) / view.zoom })}
            className="w-full accent-primary"
          />
        </label>

        <DialogFooter>
          <Button type="button" variant="ghost" size="sm" disabled={busy} onClick={onCancel}>
            {t("common.cancel")}
          </Button>
          <Button
            type="button"
            variant="secondary"
            size="sm"
            disabled={!source || busy || failed}
            onClick={() => source && setView(initialView(source))}
          >
            {t("imageCrop.reset")}
          </Button>
          <Button
            type="button"
            size="sm"
            data-testid="image-crop-confirm"
            disabled={!source || busy || failed}
            onClick={confirm}
          >
            {busy ? <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" /> : null}
            <span>{busy ? t("imageCrop.uploading") : t("imageCrop.confirm")}</span>
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
