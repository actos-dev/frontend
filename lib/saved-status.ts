export const SAVE_LOOKUP_LIMIT = 100;

type ResolveStatus = (saved: boolean | undefined) => void;
type Batch = Map<string, ResolveStatus[]>;
const pending = new Map<string, Batch>();

async function flushSavedStatus(viewerId: string, batch: Batch) {
  pending.delete(viewerId);
  const ids = [...batch.keys()];

  for (let start = 0; start < ids.length; start += SAVE_LOOKUP_LIMIT) {
    const chunk = ids.slice(start, start + SAVE_LOOKUP_LIMIT);
    let saved: Set<string> | undefined;
    try {
      const params = new URLSearchParams({ content_ids: chunk.join(",") });
      const response = await fetch(`/api/me/saves/status?${params}`, { cache: "no-store" });
      if (response.ok) {
        const data: { saved?: string[] } = await response.json();
        if (Array.isArray(data.saved)) saved = new Set(data.saved);
      }
    } catch {
      // Keep the status unknown when the lookup fails.
    }

    for (const id of chunk) {
      for (const resolve of batch.get(id) ?? []) resolve(saved?.has(id));
    }
  }
}

/** Coalesce newly mounted controls from the same viewer into a single lookup. */
export function lookupSavedStatus(viewerId: string, contentId: string) {
  let batch = pending.get(viewerId);
  if (!batch) {
    const nextBatch: Batch = new Map();
    pending.set(viewerId, nextBatch);
    setTimeout(() => void flushSavedStatus(viewerId, nextBatch), 0);
    batch = nextBatch;
  }

  return new Promise<boolean | undefined>((resolve) => {
    const resolvers = batch.get(contentId);
    if (resolvers) resolvers.push(resolve);
    else batch.set(contentId, [resolve]);
  });
}
