import "server-only";

import type { Actos, NotificationSummary } from "actos";
import type { NotificationRow } from "@/components/inbox/notification-card";
import { excerpt } from "@/lib/render/excerpt";

const REPLY_KINDS = new Set(["comment_on_post", "reply_to_comment", "reply", "mention"]);

export async function withReplyPreviews(
  client: Actos,
  notifications: NotificationSummary[],
): Promise<NotificationRow[]> {
  const ids = [
    ...new Set(
      notifications
        .filter(({ kind, targetType }) => targetType === "content" && REPLY_KINDS.has(kind))
        .map(({ targetId }) => targetId),
    ),
  ];

  const replies = new Map<string, NonNullable<NotificationRow["reply"]>>();
  for (let start = 0; start < ids.length; start += 8) {
    await Promise.all(
      ids.slice(start, start + 8).map(async (id) => {
        const detail = await client.comments.get(id).catch(() => null);
        const comment = detail?.comment;
        if (!comment || comment.deleted) return;

        const body = comment.body ?? "";
        const preview =
          comment.bodyFormat === "plain"
            ? Array.from(body.replace(/\s+/g, " ").trim()).slice(0, 180).join("")
            : excerpt(body, 180);
        const post = detail.ancestors?.find(({ contentType }) => contentType === "post");
        replies.set(id, {
          postId: post?.id,
          preview,
          hasImages: Boolean(comment.attachments?.length),
        });
      }),
    );
  }

  return notifications.map((notification) => ({
    ...notification,
    reply: replies.get(notification.targetId),
  }));
}
