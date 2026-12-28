"use client";

import type { Attachment } from "actos";
import { ExternalLink, Maximize2, X } from "lucide-react";
import Image from "next/image";
import Link from "next/link";
import { type ReactNode, useState } from "react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from "@/components/ui/dialog";
import { useTranslation } from "@/lib/i18n";
import { cn } from "@/lib/utils";

export interface PostAttachmentsProps {
  attachments?: Attachment[] | null;
  thumbnailUrl?: string | null;
  /** In lists: the images link to the post instead of opening the lightbox. */
  href?: string;
  linkLabel?: string;
  className?: string;
}

// The one sizing rule for attachment images: feed, post page, comments and
// composer previews all render through this component.
const MAX_FRAME_WIDTH = 576; // max-w-xl
const MAX_FRAME_HEIGHT = 520;
/** Narrower than this (long screenshots), the frame crops from the top. */
const MIN_FRAME_RATIO = 0.5;
const GRID_CELL_WIDTH = 282;

/** Frame and `sizes` for one image, reserved from the server's dimensions. */
function frameFor(att: Attachment, index: number, count: number) {
  const ratio = att.width && att.height ? att.width / att.height : null;
  const cropTop = ratio !== null && ratio < MIN_FRAME_RATIO;
  const base = "relative block overflow-hidden border border-border bg-bg-subtle text-left";

  if (count === 1) {
    if (!att.width || ratio === null) {
      return {
        className: cn(base, "aspect-video w-full rounded-lg"),
        style: undefined,
        sizes: `(max-width: 640px) 100vw, ${MAX_FRAME_WIDTH}px`,
        cropTop,
      };
    }
    const frameRatio = Math.max(ratio, MIN_FRAME_RATIO);
    // Never wider than the file itself, so small images are not blown up.
    const width = Math.round(Math.min(MAX_FRAME_WIDTH, att.width, MAX_FRAME_HEIGHT * frameRatio));
    return {
      className: cn(base, "rounded-lg"),
      style: {
        aspectRatio: cropTop ? "1 / 2" : `${att.width} / ${att.height}`,
        width: "100%",
        maxWidth: `${width}px`,
      },
      sizes: `(max-width: ${width + 80}px) 100vw, ${width}px`,
      cropTop,
    };
  }

  const tall = count === 3 && index === 0;
  // `object-cover` scales a wide image by its height, so it needs more pixels
  // than the cell is wide.
  const zoom = Math.max(1, (ratio ?? 1) * (tall ? 2 : 1));
  return {
    className: cn(base, "rounded-md", tall ? "row-span-2" : "aspect-square"),
    style: undefined,
    sizes: `(max-width: 640px) ${Math.round(50 * zoom)}vw, ${Math.round(GRID_CELL_WIDTH * zoom)}px`,
    cropTop,
  };
}

type Frame = Pick<ReturnType<typeof frameFor>, "className" | "style"> & { image: ReactNode };

/** Lays the frames out; with `href` the whole set is one link to the post. */
function Gallery({
  attachments,
  href,
  linkLabel,
  children,
}: {
  attachments: Attachment[];
  href?: string;
  linkLabel?: string;
  children: (att: Attachment, index: number, frame: Frame) => ReactNode;
}) {
  const items = attachments.map((att, index) => {
    const { sizes, cropTop, ...frame } = frameFor(att, index, attachments.length);
    return children(att, index, {
      ...frame,
      image: (
        <Image
          // Never the 320px thumbnail; the optimizer resizes `url` to `sizes`.
          src={att.url || att.thumbnailUrl}
          alt=""
          fill
          sizes={sizes}
          className={cn("object-cover", cropTop && "object-top")}
        />
      ),
    });
  });
  const className = cn(
    "grid max-w-xl gap-3",
    attachments.length === 1 ? "grid-cols-1 justify-items-start" : "grid-cols-2",
  );

  return href ? (
    <Link
      href={href}
      aria-label={linkLabel}
      data-testid="attachment-link"
      className={cn(
        className,
        "relative z-10 rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
      )}
    >
      {items}
    </Link>
  ) : (
    <div className={className}>{items}</div>
  );
}

export function PostAttachments({
  attachments,
  thumbnailUrl,
  href,
  linkLabel,
  className,
}: PostAttachmentsProps) {
  const [selectedImage, setSelectedImage] = useState<string | null>(null);
  const { t } = useTranslation();

  // Filter image attachments
  const imageAttachments = (attachments || []).filter(
    (att) =>
      att.url &&
      (att.mimeType?.startsWith("image/") ||
        /\.(webp|png|jpe?g|gif|svg)$/i.test(att.url) ||
        Boolean(att.thumbnailUrl)),
  );

  // If no image attachments but a thumbnailUrl is provided
  const hasOnlyThumbnail = imageAttachments.length === 0 && Boolean(thumbnailUrl);

  if (imageAttachments.length === 0 && !hasOnlyThumbnail) {
    return null;
  }

  return (
    <section
      data-testid="post-attachments"
      aria-label={t("postAttachments.label")}
      className={cn("pt-2 pb-2", className)}
    >
      {/* Standalone Thumbnail */}
      {hasOnlyThumbnail && thumbnailUrl && (
        <button
          type="button"
          onClick={() => setSelectedImage(thumbnailUrl)}
          className="group relative block w-full max-w-xl overflow-hidden rounded-lg border border-border bg-bg-subtle text-left"
          aria-label={t("postAttachments.enlarge")}
        >
          <Image
            src={thumbnailUrl}
            alt={t("postAttachments.content_image")}
            width={1200}
            height={675}
            className="h-auto max-h-[520px] w-full object-cover"
          />
          <span className="absolute right-3 top-3 rounded-md bg-overlay/70 p-2 text-white opacity-0 transition-opacity group-hover:opacity-100 group-focus-visible:opacity-100">
            <Maximize2 className="w-4 h-4" />
          </span>
        </button>
      )}

      {/* Attachments Grid / Single Image */}
      {!hasOnlyThumbnail && imageAttachments.length > 0 && (
        <Gallery attachments={imageAttachments.slice(0, 4)} href={href} linkLabel={linkLabel}>
          {(att, index, frame) =>
            href ? (
              <div
                key={att.id || index}
                data-testid="attachment-item"
                className={frame.className}
                style={frame.style}
              >
                {frame.image}
              </div>
            ) : (
              <button
                type="button"
                key={att.id || index}
                data-testid="attachment-item"
                onClick={() => setSelectedImage(att.url || att.thumbnailUrl)}
                className={cn(frame.className, "group")}
                style={frame.style}
                aria-label={t("postAttachments.enlarge_numbered", { number: index + 1 })}
              >
                {frame.image}
                <span className="absolute inset-0 grid place-items-center bg-overlay/25 opacity-0 transition-opacity group-hover:opacity-100 group-focus-visible:opacity-100">
                  <Maximize2 className="h-5 w-5 text-white" />
                </span>
              </button>
            )
          }
        </Gallery>
      )}

      {/* Lightbox / Modal */}
      <Dialog
        open={Boolean(selectedImage)}
        onOpenChange={(open) => !open && setSelectedImage(null)}
      >
        <DialogContent className="max-w-5xl border-border bg-background p-3 pt-11">
          <div className="sr-only">
            <DialogTitle>{t("postAttachments.preview_title")}</DialogTitle>
            <DialogDescription>{t("postAttachments.preview_description")}</DialogDescription>
          </div>
          <div className="relative flex flex-col items-center justify-center min-h-[300px]">
            {selectedImage && (
              <Image
                src={selectedImage}
                alt={t("postAttachments.enlarged_alt")}
                width={1600}
                height={1200}
                className="h-auto max-h-[82vh] w-auto object-contain"
              />
            )}
            <div className="flex items-center justify-between w-full px-2 pt-2 text-xs text-muted-foreground">
              {selectedImage ? (
                <a
                  href={selectedImage}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1 hover:text-foreground transition-colors"
                >
                  <ExternalLink className="w-3.5 h-3.5" />
                  <span>{t("postAttachments.open_original")}</span>
                </a>
              ) : null}
              <DialogClose asChild>
                <Button variant="ghost" size="sm" className="h-7 px-2">
                  <X className="w-3.5 h-3.5 mr-1" />
                  {t("common.close")}
                </Button>
              </DialogClose>
            </div>
          </div>
        </DialogContent>
      </Dialog>
    </section>
  );
}
