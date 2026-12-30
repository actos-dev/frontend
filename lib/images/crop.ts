/** The maths and the canvas step behind the fixed-ratio image cropper. */

export interface Size {
  width: number;
  height: number;
}

/** What part of the source is framed: a zoom factor and the frame's centre in source pixels. */
export interface CropView {
  zoom: number;
  centerX: number;
  centerY: number;
}

export interface CropRect extends Size {
  x: number;
  y: number;
}

export const MIN_ZOOM = 1;
export const MAX_ZOOM = 4;

function clamp(value: number, min: number, max: number): number {
  return Math.min(Math.max(value, min), max);
}

/** The largest rectangle of the given ratio that fits inside the source. */
function baseFrame(source: Size, aspect: number): Size {
  return source.width / source.height > aspect
    ? { width: source.height * aspect, height: source.height }
    : { width: source.width, height: source.width / aspect };
}

/** Keeps the zoom in range and the frame inside the source. */
export function clampView(view: CropView, source: Size, aspect: number): CropView {
  const zoom = clamp(view.zoom, MIN_ZOOM, MAX_ZOOM);
  const base = baseFrame(source, aspect);
  const halfWidth = base.width / zoom / 2;
  const halfHeight = base.height / zoom / 2;
  return {
    zoom,
    centerX: clamp(view.centerX, halfWidth, source.width - halfWidth),
    centerY: clamp(view.centerY, halfHeight, source.height - halfHeight),
  };
}

export function initialView(source: Size): CropView {
  return { zoom: MIN_ZOOM, centerX: source.width / 2, centerY: source.height / 2 };
}

export function cropRect(view: CropView, source: Size, aspect: number): CropRect {
  const { zoom, centerX, centerY } = clampView(view, source, aspect);
  const base = baseFrame(source, aspect);
  const width = base.width / zoom;
  const height = base.height / zoom;
  return { x: centerX - width / 2, y: centerY - height / 2, width, height };
}

/**
 * The exported size: never upscaled, never above `max`, and exactly the ratio
 * of `max` so the server's own centre crop removes nothing.
 */
export function outputSize(rect: Size, max: Size): Size {
  const aspect = max.width / max.height;
  const height = clamp(Math.round(rect.height), 1, max.height);
  return { width: Math.round(height * aspect), height };
}

/** Draws the framed area to a canvas and encodes it (PNG where WebP encoding is missing). */
export function cropToBlob(image: CanvasImageSource, rect: CropRect, max: Size): Promise<Blob> {
  const size = outputSize(rect, max);
  const canvas = document.createElement("canvas");
  canvas.width = size.width;
  canvas.height = size.height;
  const context = canvas.getContext("2d");
  if (!context) return Promise.reject(new Error("Canvas is not available"));
  context.imageSmoothingQuality = "high";
  context.drawImage(image, rect.x, rect.y, rect.width, rect.height, 0, 0, size.width, size.height);
  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (blob) => (blob ? resolve(blob) : reject(new Error("Image could not be encoded"))),
      "image/webp",
      0.92,
    );
  });
}
