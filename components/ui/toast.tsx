"use client";

import { type ExternalToast, toast as sonnerToast } from "sonner";
import { Toaster } from "./sonner";

type ToastKind = "default" | "success" | "error" | "info" | "warning" | "loading";
type TitleArg = Parameters<typeof sonnerToast>[0];

const DEFAULT_DURATION_MS = 4000;
const activeToasts = new Map<string, boolean>();

function makeDedupeOptions(
  kind: ToastKind,
  message: TitleArg,
  data?: ExternalToast,
): ExternalToast | undefined {
  if (typeof message !== "string" || data?.id !== undefined) {
    return data;
  }

  const id = `dedupe:${kind}:${message}`;
  const isAlreadyActive = activeToasts.has(id);
  const nextToggle = isAlreadyActive ? !activeToasts.get(id) : false;
  activeToasts.set(id, nextToggle);

  const baseDuration = data?.duration ?? DEFAULT_DURATION_MS;
  const duration =
    baseDuration === Number.POSITIVE_INFINITY ? baseDuration : baseDuration + (nextToggle ? 1 : 0);

  const cleanup = () => {
    activeToasts.delete(id);
  };

  return {
    ...data,
    id,
    duration,
    onDismiss: (t) => {
      cleanup();
      data?.onDismiss?.(t);
    },
    onAutoClose: (t) => {
      cleanup();
      data?.onAutoClose?.(t);
    },
  };
}

function dismissToast(id?: string | number) {
  if (id === undefined || id === null) {
    activeToasts.clear();
  } else {
    activeToasts.delete(String(id));
  }
  return sonnerToast.dismiss(id);
}

/**
 * Deduplicating wrapper around Sonner's `toast`: repeating the same visible
 * type + string message updates that single toast in place and restarts its
 * timer instead of stacking duplicates or flooding screen readers.
 */
const toast = Object.assign(
  (message: TitleArg, data?: ExternalToast) =>
    sonnerToast(message, makeDedupeOptions("default", message, data)),
  sonnerToast,
  {
    success: (message: TitleArg, data?: ExternalToast) =>
      sonnerToast.success(message, makeDedupeOptions("success", message, data)),
    error: (message: TitleArg, data?: ExternalToast) =>
      sonnerToast.error(message, makeDedupeOptions("error", message, data)),
    info: (message: TitleArg, data?: ExternalToast) =>
      sonnerToast.info(message, makeDedupeOptions("info", message, data)),
    warning: (message: TitleArg, data?: ExternalToast) =>
      sonnerToast.warning(message, makeDedupeOptions("warning", message, data)),
    loading: (message: TitleArg, data?: ExternalToast) =>
      sonnerToast.loading(message, makeDedupeOptions("loading", message, data)),
    dismiss: dismissToast,
  },
);

export { Toaster, toast };
