"use client";

import type { Actor, Community, Post, TagMatch } from "actos";
import { Search, SearchX, X } from "lucide-react";
import { useSearchParams } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import { PostCard } from "@/components/feed/post-card";
import { OfflineState } from "@/components/offline/offline-state";
import { LoadMore } from "@/components/pagination/load-more";
import { ActorSearchCard } from "@/components/search/actor-search-card";
import { CommentSearchCard } from "@/components/search/comment-search-card";
import { CommunitySearchRow } from "@/components/search/community-search-row";
import { TagSearchRow } from "@/components/search/tag-search-row";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { Input } from "@/components/ui/input";
import { Skeleton, SkeletonPostCard } from "@/components/ui/skeleton";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { toast } from "@/components/ui/toast";
import { isNetworkError, networkAwareMessage, useOnReconnect } from "@/lib/connectivity";
import { useTranslation } from "@/lib/i18n";
import { parseSearchTab, SEARCH_TABS, type SearchTabType } from "@/lib/search-tabs";
import { useSessionStore } from "@/lib/stores/session-store";
import { fetchVoteMapClient, type VoteMap } from "@/lib/votes";

const RECENT_SEARCHES_KEY = "actos:recent-searches";
const MAX_RECENT_SEARCHES = 6;

type SearchResult = Post | Actor | TagMatch | Community;

function resultIdentity(item: SearchResult): string {
  return "id" in item ? item.id : `tag:${item.name}`;
}

/**
 * The API has no community search (BE-017), so the Communities tab filters the
 * directory page the browser already loaded. This is deliberately narrow and
 * labeled as such in the UI; it never claims to search every community.
 */
function filterCommunities(items: Community[], query: string): Community[] {
  const needle = query.trim().toLowerCase();
  if (!needle) return items;
  return items.filter(
    (community) =>
      community.name.toLowerCase().includes(needle) ||
      community.description.toLowerCase().includes(needle),
  );
}

function readRecentSearches(): string[] {
  try {
    const stored = window.localStorage.getItem(RECENT_SEARCHES_KEY);
    const parsed: unknown = stored ? JSON.parse(stored) : [];
    return Array.isArray(parsed)
      ? parsed
          .filter((item): item is string => typeof item === "string")
          .slice(0, MAX_RECENT_SEARCHES)
      : [];
  } catch {
    return [];
  }
}

export function SearchView() {
  const searchParams = useSearchParams();
  const { t } = useTranslation();

  const urlQ = searchParams.get("q") || "";
  const urlType = parseSearchTab(searchParams.get("type"));

  const [inputQuery, setInputQuery] = useState(urlQ);
  const [submittedQuery, setSubmittedQuery] = useState(urlQ);
  const [activeTab, setActiveTab] = useState<SearchTabType>(urlType);

  const [results, setResults] = useState<SearchResult[]>([]);
  const [recentSearches, setRecentSearches] = useState<string[]>([]);
  const [nextCursor, setNextCursor] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [isLoadingMore, setIsLoadingMore] = useState(false);
  const [unreachable, setUnreachable] = useState(false);
  const [votes, setVotes] = useState<VoteMap>({});
  const [votesPrincipalId, setVotesPrincipalId] = useState<string | null>(null);
  const authStatus = useSessionStore((state) => state.status);
  const sessionUserId = useSessionStore((state) => state.user?.id ?? null);
  const viewerId = authStatus === "authenticated" ? sessionUserId : null;

  const abortControllerRef = useRef<AbortController | null>(null);
  const debounceTimerRef = useRef<NodeJS.Timeout | null>(null);

  const prevParamsRef = useRef(searchParams.toString());

  useEffect(() => {
    setRecentSearches(readRecentSearches());
  }, []);

  const rememberSearch = useCallback((query: string) => {
    setRecentSearches((current) => {
      const next = [
        query,
        ...current.filter((item) => item.toLowerCase() !== query.toLowerCase()),
      ].slice(0, MAX_RECENT_SEARCHES);
      try {
        window.localStorage.setItem(RECENT_SEARCHES_KEY, JSON.stringify(next));
      } catch {
        // Search remains fully usable when storage is unavailable.
      }
      return next;
    });
  }, []);

  // Sync state only when URL searchParams changes externally (e.g. back/forward navigation)
  useEffect(() => {
    const currentStr = searchParams.toString();
    if (currentStr !== prevParamsRef.current) {
      prevParamsRef.current = currentStr;
      const q = searchParams.get("q") || "";
      const type = parseSearchTab(searchParams.get("type"));
      setInputQuery(q);
      setSubmittedQuery(q);
      setActiveTab(type);
    }
  }, [searchParams]);

  // Execute search request with AbortController
  const performSearch = useCallback(
    async (queryText: string, tab: SearchTabType) => {
      const trimmed = queryText.trim();
      if (!trimmed) {
        setResults([]);
        setNextCursor(null);
        setIsLoading(false);
        return;
      }

      // 1. İptal edilebilir istek: Abort previous request (Plan §Faz 12)
      abortControllerRef.current?.abort();
      const controller = new AbortController();
      abortControllerRef.current = controller;

      setIsLoading(true);
      setUnreachable(false);

      try {
        // The Communities tab is client-side only: there is no community
        // search endpoint, so it fetches the directory and filters that page.
        if (tab === "community") {
          const res = await fetch("/api/communities?limit=25", {
            signal: controller.signal,
            cache: "no-store",
          });
          const data = await res.json();
          if (!res.ok || !data.ok) {
            if (!controller.signal.aborted) {
              toast.error(data.detail || data.title || t("searchPage.search_error"));
            }
            return;
          }
          if (!controller.signal.aborted) {
            const loaded: Community[] = data.communities || [];
            setResults(filterCommunities(loaded, trimmed));
            setNextCursor(data.nextCursor ?? null);
            setSubmittedQuery(trimmed);
            rememberSearch(trimmed);
          }
          return;
        }

        const params = new URLSearchParams();
        params.set("q", trimmed);
        params.set("type", tab);
        params.set("limit", "25");

        const res = await fetch(`/api/search?${params.toString()}`, {
          signal: controller.signal,
        });
        const data = await res.json();

        if (!res.ok || !data.ok) {
          if (!controller.signal.aborted) {
            toast.error(data.detail || data.title || t("searchPage.search_error"));
          }
          return;
        }

        if (!controller.signal.aborted) {
          const items: SearchResult[] = data.items || [];
          setResults(items);
          setNextCursor(data.nextCursor ?? null);
          setSubmittedQuery(trimmed);
          rememberSearch(trimmed);

          // P0-06: a fresh search replaces the vote map wholesale rather than
          // merging, since the previous results are gone. Anonymous viewers
          // never trigger this request.
          if (tab === "post" && viewerId && useSessionStore.getState().user?.id === viewerId) {
            const ids = (items as Post[]).map((post) => post.id);
            const newVotes = await fetchVoteMapClient(ids);
            if (!controller.signal.aborted && useSessionStore.getState().user?.id === viewerId) {
              setVotes(newVotes);
              setVotesPrincipalId(viewerId);
            }
          } else if (tab !== "post") {
            setVotes({});
            setVotesPrincipalId(null);
          }
        }
      } catch (err: unknown) {
        if (isNetworkError(err)) {
          // Results of an earlier query or tab do not answer this one.
          setResults([]);
          setNextCursor(null);
          setUnreachable(true);
        } else if ((err as Error).name !== "AbortError") {
          toast.error(networkAwareMessage(err, t, t("searchPage.search_network_error")));
        }
      } finally {
        if (!controller.signal.aborted) {
          setIsLoading(false);
        }
      }
    },
    [rememberSearch, t, viewerId],
  );

  useOnReconnect(() => {
    if (unreachable) void performSearch(inputQuery, activeTab);
  });

  // Initial load if query is in URL
  useEffect(() => {
    if (urlQ) {
      performSearch(urlQ, activeTab);
    }
  }, [urlQ, activeTab, performSearch]);

  // Update URL helper (uses history.replaceState to prevent flooding browser history)
  const syncUrl = (q: string, type: SearchTabType) => {
    const params = new URLSearchParams();
    if (q.trim()) params.set("q", q.trim());
    if (type !== "post") params.set("type", type);
    const newUrl = `/search${params.toString() ? `?${params.toString()}` : ""}`;
    window.history.replaceState(null, "", newUrl);
  };

  // Handle Input Typing: Instant Skeleton + Cancel + 300ms Debounce
  const handleInputChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const value = e.target.value;
    setInputQuery(value);

    // Cancel pending timer
    if (debounceTimerRef.current) {
      clearTimeout(debounceTimerRef.current);
    }

    // Cancel any active inflight request immediately
    abortControllerRef.current?.abort();

    if (!value.trim()) {
      setIsLoading(false);
      setSubmittedQuery("");
      setResults([]);
      setNextCursor(null);
      setVotes({});
      syncUrl("", activeTab);
      return;
    }

    // Kritik Kural: Arama kutusuna yazılırken anında Skeleton yükleme durumu gösterilmeli
    setIsLoading(true);

    // Kritik Kural: 300ms debounce ile sunucuya gereksiz istek engellenmeli
    debounceTimerRef.current = setTimeout(() => {
      syncUrl(value, activeTab);
      performSearch(value, activeTab);
    }, 300);
  };

  // Handle Clear Button (x)
  const handleClear = () => {
    if (debounceTimerRef.current) {
      clearTimeout(debounceTimerRef.current);
    }
    abortControllerRef.current?.abort();

    setInputQuery("");
    setSubmittedQuery("");
    setResults([]);
    setNextCursor(null);
    setVotes({});
    setIsLoading(false);
    syncUrl("", activeTab);
  };

  // Handle Tab Switch
  const handleTabChange = (value: string) => {
    const newTab = value as SearchTabType;
    setActiveTab(newTab);
    syncUrl(inputQuery, newTab);

    if (debounceTimerRef.current) {
      clearTimeout(debounceTimerRef.current);
    }
    abortControllerRef.current?.abort();

    if (inputQuery.trim()) {
      setIsLoading(true);
      performSearch(inputQuery, newTab);
    }
  };

  // Keyset Cursor Pagination
  const handleLoadMore = async (cursor: string) => {
    if (isLoadingMore || !submittedQuery.trim()) return;
    setIsLoadingMore(true);

    try {
      if (activeTab === "community") {
        const communityParams = new URLSearchParams({ limit: "25", cursor });
        const communityRes = await fetch(`/api/communities?${communityParams.toString()}`, {
          cache: "no-store",
        });
        const communityData = await communityRes.json();
        if (!communityRes.ok || !communityData.ok) {
          toast.error(communityData.detail || t("searchPage.load_more_error"));
          return;
        }
        const loaded: Community[] = communityData.communities || [];
        const filteredNew = filterCommunities(loaded, submittedQuery);
        setResults((prev) => {
          const existingIds = new Set(prev.map(resultIdentity));
          return [...prev, ...filteredNew.filter((item) => !existingIds.has(resultIdentity(item)))];
        });
        setNextCursor(communityData.nextCursor ?? null);
        return;
      }

      const params = new URLSearchParams();
      params.set("q", submittedQuery.trim());
      params.set("type", activeTab);
      params.set("cursor", cursor);
      params.set("limit", "25");

      const res = await fetch(`/api/search?${params.toString()}`);
      const data = await res.json();

      if (!res.ok || !data.ok) {
        toast.error(data.detail || data.title || t("searchPage.load_more_error"));
        return;
      }

      const newItems: SearchResult[] = data.items || [];
      const newNextCursor = data.nextCursor ?? null;

      setResults((prev) => {
        const existingIds = new Set(prev.map(resultIdentity));
        const filtered = newItems.filter((item) => !existingIds.has(resultIdentity(item)));
        return [...prev, ...filtered];
      });

      setNextCursor(newNextCursor);

      // P0-06: fetch the viewer's votes for the newly appended post results.
      if (activeTab === "post" && useSessionStore.getState().status === "authenticated") {
        const newVotes = await fetchVoteMapClient((newItems as Post[]).map((post) => post.id));
        setVotes((prev) => ({ ...prev, ...newVotes }));
      }
    } catch (error) {
      toast.error(networkAwareMessage(error, t, t("searchPage.load_more_network_error")));
    } finally {
      setIsLoadingMore(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Arama Çubuğu */}
      <div className="relative max-w-2xl">
        <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground pointer-events-none" />
        <Input
          type="text"
          value={inputQuery}
          onChange={handleInputChange}
          placeholder={t("searchPage.placeholder")}
          className="pl-10 pr-10 h-11 text-base sm:text-sm rounded-xl bg-surface-2 border-border/70 focus-visible:ring-primary shadow-xs"
          aria-label={t("searchPage.input_label")}
          autoFocus
        />
        {inputQuery && (
          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={handleClear}
            className="absolute right-2 top-1/2 -translate-y-1/2 h-7 w-7 p-0 rounded-lg text-muted-foreground hover:text-foreground cursor-pointer"
            aria-label={t("searchPage.clear")}
          >
            <X className="w-4 h-4" />
          </Button>
        )}
      </div>

      {/* Sekmeler kayıt üzerinden üretilir; yeni herkese açık türler buraya eklenebilir. */}
      <Tabs value={activeTab} onValueChange={handleTabChange} className="w-full">
        <TabsList className="grid w-full grid-cols-4 rounded-xl bg-surface-2 p-1 sm:inline-flex sm:w-auto">
          {SEARCH_TABS.map((tab) => (
            <TabsTrigger
              key={tab.value}
              value={tab.value}
              onClick={() => handleTabChange(tab.value)}
              className="rounded-lg text-xs sm:text-sm"
            >
              {t(tab.labelKey)}
            </TabsTrigger>
          ))}
        </TabsList>
      </Tabs>

      {/* Sonuç Alanı */}
      <div className="pt-2">
        {/* 1. Yükleme Durumu: Skeleton */}
        {isLoading ? (
          <div data-testid="search-loading" className="space-y-4">
            {activeTab === "actor" || activeTab === "community" ? (
              <div className="space-y-3">
                <Skeleton className="h-20 w-full rounded-xl" />
                <Skeleton className="h-20 w-full rounded-xl" />
                <Skeleton className="h-20 w-full rounded-xl" />
              </div>
            ) : (
              <div className="divide-y divide-border/40">
                <SkeletonPostCard />
                <SkeletonPostCard />
                <SkeletonPostCard />
              </div>
            )}
          </div>
        ) : !inputQuery.trim() ? (
          /* 2. Boş Durum: Arama yapılmadığında */
          <div className="space-y-6 py-12 px-4 sm:px-6">
            <EmptyState
              icon={Search}
              title={t("searchPage.start_title")}
              description={t("searchPage.start_description")}
            />
            {recentSearches.length > 0 && (
              <div className="mx-auto max-w-md space-y-2 text-center">
                <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                  {t("searchPage.recent")}
                </p>
                <div className="flex flex-wrap justify-center gap-2">
                  {recentSearches.map((query) => (
                    <button
                      key={query}
                      type="button"
                      className="rounded-full border border-border px-3 py-1 text-xs text-foreground hover:bg-surface-2"
                      onClick={() => {
                        setInputQuery(query);
                        syncUrl(query, activeTab);
                        void performSearch(query, activeTab);
                      }}
                    >
                      {query}
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>
        ) : unreachable ? (
          <OfflineState onRetry={() => performSearch(inputQuery, activeTab)} />
        ) : results.length === 0 ? (
          /* 3. Boş Durum: Sıfır sonuç */
          <div className="py-12 px-4 sm:px-6">
            <EmptyState
              icon={SearchX}
              title={t("searchPage.no_results", { query: submittedQuery || inputQuery })}
              description={t("searchPage.no_results_description")}
              action={{
                label: t("searchPage.browse_tags"),
                href: "/tags",
                variant: "outline",
              }}
            />
          </div>
        ) : (
          /* 4. Sonuç Listesi */
          <div data-testid="search-results">
            {activeTab === "post" && (
              <div className="divide-y divide-border/40 -mx-4 sm:-mx-6">
                {(results as Post[]).map((post) => (
                  <PostCard
                    key={post.id}
                    post={post}
                    initialUserVote={votesPrincipalId === viewerId ? (votes[post.id] ?? 0) : 0}
                    initialViewerId={viewerId}
                    highlightQuery={submittedQuery || inputQuery}
                  />
                ))}
              </div>
            )}

            {activeTab === "comment" && (
              <div className="divide-y divide-border/40 -mx-4 sm:-mx-6">
                {(results as Post[]).map((comment) => (
                  <CommentSearchCard
                    key={comment.id}
                    comment={comment}
                    highlightQuery={submittedQuery || inputQuery}
                  />
                ))}
              </div>
            )}

            {activeTab === "actor" && (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                {(results as Actor[]).map((actor) => (
                  <ActorSearchCard
                    key={actor.id || actor.username}
                    actor={actor}
                    highlightQuery={submittedQuery || inputQuery}
                  />
                ))}
              </div>
            )}

            {activeTab === "tag" && (
              <div className="divide-y divide-border/40 -mx-4 sm:-mx-6">
                {(results as TagMatch[]).map((tag) => (
                  <TagSearchRow
                    key={tag.name}
                    tag={tag}
                    highlightQuery={submittedQuery || inputQuery}
                  />
                ))}
              </div>
            )}

            {activeTab === "community" && (
              <div className="space-y-2">
                <p className="px-1 text-xs text-fg-muted">{t("searchPage.communities_note")}</p>
                <div className="divide-y divide-border/40 -mx-4 sm:-mx-6">
                  {(results as Community[]).map((community) => (
                    <CommunitySearchRow
                      key={community.id}
                      community={community}
                      highlightQuery={submittedQuery || inputQuery}
                    />
                  ))}
                </div>
              </div>
            )}

            <LoadMore
              nextCursor={nextCursor}
              onLoadMore={handleLoadMore}
              isLoading={isLoadingMore}
              label={t("searchPage.load_more")}
              loadingLabel={t("searchPage.loading_more")}
            />
          </div>
        )}
      </div>
    </div>
  );
}
