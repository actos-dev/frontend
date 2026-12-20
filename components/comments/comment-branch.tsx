"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { CommentNodeComponent, type CommentNodeProps } from "@/components/comments/comment-node";

type CommentBranchProps = Pick<
  CommentNodeProps,
  "comment" | "postId" | "postAuthorId" | "postAuthorUsername" | "highlightedCommentId"
>;

export function CommentBranch(props: CommentBranchProps) {
  const router = useRouter();
  const [collapsedIds, setCollapsedIds] = useState<Set<string>>(() => new Set());

  return (
    <CommentNodeComponent
      {...props}
      collapsedIds={collapsedIds}
      onToggleCollapse={(id) => {
        setCollapsedIds((previous) => {
          const next = new Set(previous);
          if (next.has(id)) next.delete(id);
          else next.add(id);
          return next;
        });
      }}
      onCommentUpdated={() => router.refresh()}
      onCommentDeleted={() => router.refresh()}
      onReplyAdded={() => router.refresh()}
    />
  );
}
