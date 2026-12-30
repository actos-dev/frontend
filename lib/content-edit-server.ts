import type { Actos } from "actos";
import { MAX_ATTACHMENTS } from "@/lib/backend-limits";
import { type ContentChanges, contentEditForm } from "@/lib/content-edit";

type ParsedContentEdit =
  | {
      ok: true;
      /** The caller's JSON, still unvalidated. */
      fields: Record<string, unknown>;
      removeAttachmentIds: string[];
      files: File[];
    }
  | { ok: false; detail: string };

/** Reads either request format of an edit and checks its attachment parts. */
export async function readContentEdit(req: Request): Promise<ParsedContentEdit> {
  let json: unknown;
  let files: File[] = [];

  if (req.headers.get("content-type")?.includes("multipart/form-data")) {
    const formData = await req.formData().catch(() => null);
    if (!formData) return { ok: false, detail: "Multipart form data could not be parsed" };

    const payload = formData.get("payload");
    if (typeof payload !== "string") return { ok: false, detail: "A payload part is required" };
    try {
      json = JSON.parse(payload);
    } catch {
      return { ok: false, detail: "The payload part must be JSON" };
    }

    const fileParts = formData.getAll("files");
    if (fileParts.some((part) => !(part instanceof Blob))) {
      return { ok: false, detail: "Each files part must be an image file" };
    }
    files = fileParts as File[];
    if (files.length > MAX_ATTACHMENTS) {
      return { ok: false, detail: `At most ${MAX_ATTACHMENTS} images are allowed` };
    }
  } else {
    json = await req.json().catch(() => null);
  }

  const fields =
    json && typeof json === "object" && !Array.isArray(json)
      ? (json as Record<string, unknown>)
      : {};

  const ids: unknown = fields.remove_attachment_ids;
  if (ids !== undefined && (!Array.isArray(ids) || ids.some((id) => typeof id !== "string"))) {
    return { ok: false, detail: "remove_attachment_ids must be an array of strings" };
  }

  return { ok: true, fields, removeAttachmentIds: (ids as string[] | undefined) ?? [], files };
}

/**
 * Sends an edit that carries new images. The SDK's `update()` methods have no
 * `files` option, but its transport passes `FormData` through unchanged.
 */
export async function sendContentEditWithFiles<T>(
  client: Actos,
  path: string,
  changes: ContentChanges,
  files: File[],
): Promise<T> {
  const response = await client.transport.request<T>({
    method: "PATCH",
    path,
    body: contentEditForm(changes, files),
  });
  return response.data;
}
