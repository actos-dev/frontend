import { dehydrate, HydrationBoundary } from "@tanstack/react-query";
import { Bell } from "lucide-react";
import type { Metadata } from "next";
import { SignInPrompt } from "@/components/auth/sign-in-prompt";
import type { InboxFilterTab } from "@/components/inbox/inbox-view";
import { InboxView } from "@/components/inbox/inbox-view";
import { ErrorStateRetry } from "@/components/ui/error-state-retry";
import { getServerClient } from "@/lib/actos";
import { describeError } from "@/lib/errors";
import { getServerLocale, getTranslations } from "@/lib/i18n";
import { inboxQueryOptions } from "@/lib/query/queries";
import { makeServerQueryClient, seedInfinitePage } from "@/lib/query/server";
import type { InboxQueryPage } from "@/lib/query/types";
import { withReplyPreviews } from "@/lib/reply-notifications";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = getTranslations(await getServerLocale());
  return { title: `${t("inbox.title")} — Actos`, description: t("inbox.description") };
}

export const dynamic = "force-dynamic";

interface InboxPageProps {
  searchParams?: Promise<{ [key: string]: string | string[] | undefined }>;
}

export default async function InboxPage(props: InboxPageProps) {
  const { t } = getTranslations(await getServerLocale());
  const rawParams = props.searchParams ? await props.searchParams : {};
  const cursor = typeof rawParams.cursor === "string" ? rawParams.cursor : undefined;
  const initialFilter: InboxFilterTab = "all";

  const client = await getServerClient();

  let viewerId: string | null = null;
  try {
    const whoami = await client.auth.whoami();
    viewerId = whoami?.actor?.id ?? null;
  } catch {
    viewerId = null;
  }
  const isAuthenticated = viewerId !== null;

  // 1. Anonim Durum: Giriş koruması [A] (Plan §Faz 13)
  // Açıkça oturum açma kartı ve /login?returnUrl=/inbox yönlendirmesi sunar
  if (!isAuthenticated) {
    return (
      <SignInPrompt
        testId="inbox-anonymous-card"
        icon={<Bell className="w-7 h-7" aria-hidden="true" />}
        title={t("inbox.anonymous.title")}
        description={t("inbox.anonymous.description")}
        loginLabel={t("inbox.anonymous.login_button")}
        registerLabel={t("inbox.anonymous.register_button")}
        returnUrl="/inbox"
      />
    );
  }

  // 2. Oturumlu Durum: client.inbox.list(...) ile bildirimleri çeker
  let notifications: InboxQueryPage["notifications"] = [];
  let nextCursor: string | null = null;
  let unreadCount = 0;
  let loadError: unknown = null;

  try {
    const res = await client.inbox.list({
      cursor,
      limit: 25,
    });
    notifications = await withReplyPreviews(client, res.notifications ?? []);
    nextCursor = res.nextCursor ?? null;
    unreadCount = res.unreadCount ?? 0;
  } catch (error) {
    // No fabricated notifications (ROADMAP.md P0-02, decision 7): render an
    // error state with retry instead.
    loadError = error;
  }

  if (loadError) {
    return (
      <div className="min-h-[calc(100vh-3.5rem)] py-6 sm:py-8 px-4 sm:px-6 max-w-4xl mx-auto">
        <ErrorStateRetry {...describeError(loadError)} />
      </div>
    );
  }

  const queryClient = makeServerQueryClient();
  const initialPage: InboxQueryPage = {
    notifications,
    nextCursor,
    unreadCount,
  };
  seedInfinitePage(
    queryClient,
    inboxQueryOptions(initialFilter, cursor, viewerId).queryKey,
    initialPage,
    cursor ?? null,
  );

  return (
    <div className="min-h-[calc(100vh-3.5rem)] py-6 sm:py-8 px-4 sm:px-6 max-w-4xl mx-auto">
      <HydrationBoundary state={dehydrate(queryClient)}>
        <InboxView
          initialFilter={initialFilter}
          initialCursor={cursor}
          initialViewerId={viewerId}
        />
      </HydrationBoundary>
    </div>
  );
}
