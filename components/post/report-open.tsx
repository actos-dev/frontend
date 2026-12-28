"use client";

import { useEffect } from "react";
import { reportView } from "@/lib/views";

/** Reports the post as opened. Runs in the browser only, so rendering or prefetching does not count. */
export function ReportOpen({ postId }: { postId: string }) {
  useEffect(() => reportView("opens", postId), [postId]);
  return null;
}
