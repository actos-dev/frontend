/**
 * The wire format of `PATCH /posts/{id}` and `PATCH /comments/{id}`, used both
 * by the browser (towards the web proxy) and by the proxy (towards the API):
 * plain JSON, or `multipart/form-data` with that JSON in a `payload` part plus
 * one `files` part per new image.
 */
export interface ContentChanges {
  title?: string;
  body?: string;
  tags?: string[];
  remove_attachment_ids?: string[];
}

export function contentEditForm(changes: ContentChanges, files: Blob[]): FormData {
  const form = new FormData();
  form.set("payload", JSON.stringify(changes));
  for (const file of files) {
    form.append("files", file, file instanceof File ? file.name : "image");
  }
  return form;
}

export function contentEditRequest(changes: ContentChanges, files: File[]): RequestInit {
  if (files.length > 0) {
    // No Content-Type header: the browser adds it with the multipart boundary.
    return { method: "PATCH", body: contentEditForm(changes, files) };
  }
  return {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(changes),
  };
}

/**
 * The message for a refused edit, when the status says more than the generic
 * "could not be saved" fallback. Returns `null` otherwise.
 */
export function editFailureMessage({
  status,
  detail,
  addedImages,
  removedImages,
  t,
}: {
  status: number;
  detail?: unknown;
  addedImages: number;
  removedImages: number;
  t: (key: string) => string;
}): string | null {
  if (status === 415) return t("editor.edit_unsupported_image");
  if (status === 413) return t("editor.edit_too_large");
  if (status === 404 && removedImages > 0) return t("editor.edit_attachment_gone");
  if (status === 400 && addedImages > 0) return t("editor.edit_images_rejected");
  // The server's own wording: a ban or ownership refusal, or the wait time.
  if ((status === 403 || status === 429) && typeof detail === "string" && detail) return detail;
  return null;
}
