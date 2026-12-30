import type { PermissionSummary } from "actos";
import { create } from "zustand";
import type { ActorType } from "@/components/ui/badge";
import { isNetworkError, networkAwareMessage } from "@/lib/connectivity";
import { t } from "@/lib/i18n";

export type ActorRole = "user" | "moderator" | "admin";

export interface SessionUser {
  id: string;
  username: string;
  displayName?: string | null;
  actorType: ActorType;
  role: ActorRole;
  permissions?: PermissionSummary[];
  avatarUrl?: string | null;
}

export type AuthStatus = "idle" | "loading" | "authenticated" | "unauthenticated";

export interface SessionState {
  user: SessionUser | null;
  status: AuthStatus;
  unreadCount: number;
  setUser: (user: SessionUser | null) => void;
  setUnreadCount: (count: number) => void;
  checkSession: () => Promise<SessionUser | null>;
  login: (
    apiKey: string,
    rememberMe?: boolean,
  ) => Promise<{ ok: boolean; user?: SessionUser; error?: string }>;
  /** Resolves to false when the server was unreachable and the session remains. */
  logout: () => Promise<boolean>;
}

export const useSessionStore = create<SessionState>((set, get) => ({
  user: null,
  status: "idle",
  unreadCount: 0,
  setUser: (user) =>
    set((state) => ({
      user,
      status: user ? "authenticated" : "unauthenticated",
      unreadCount: state.user?.id === user?.id ? state.unreadCount : 0,
    })),
  setUnreadCount: (count) => set({ unreadCount: count }),

  checkSession: async () => {
    const previousStatus = get().status;
    set({ status: "loading" });
    try {
      const res = await fetch("/api/session", {
        method: "GET",
        headers: { credentials: "same-origin" },
        cache: "no-store",
      });

      // GET /api/session always answers 200 with `{ ok: true, user }`, where
      // `user` is null for a signed-out visitor (P0-07). That is not an
      // error state, just the normal signed-out shape.
      if (res.ok) {
        const data = await res.json();
        if (data.ok && data.user) {
          set((state) => ({
            user: data.user,
            status: "authenticated",
            unreadCount: state.user?.id === data.user.id ? state.unreadCount : 0,
          }));
          return data.user;
        }
      }
      set({ user: null, status: "unauthenticated", unreadCount: 0 });
      return null;
    } catch (error) {
      // An unreachable server says nothing about the session, so keep what was
      // known instead of showing the viewer as signed out.
      if (isNetworkError(error)) {
        set({ status: previousStatus });
        return get().user;
      }
      set({ user: null, status: "unauthenticated", unreadCount: 0 });
      return null;
    }
  },

  login: async (apiKey: string, rememberMe = false) => {
    set({ status: "loading" });
    try {
      const res = await fetch("/api/session", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ apiKey, rememberMe }),
      });

      const data = await res.json();
      if (res.ok && data.ok && data.user) {
        set((state) => ({
          user: data.user,
          status: "authenticated",
          unreadCount: state.user?.id === data.user.id ? state.unreadCount : 0,
        }));
        return { ok: true, user: data.user };
      }

      set({ user: null, status: "unauthenticated", unreadCount: 0 });
      return {
        ok: false,
        error: data.detail || data.title || "Giriş yapılamadı.",
      };
    } catch (err) {
      set({ user: null, status: "unauthenticated", unreadCount: 0 });
      return {
        ok: false,
        error: networkAwareMessage(err, t, err instanceof Error ? err.message : "Bağlantı hatası."),
      };
    }
  },

  logout: async () => {
    try {
      await fetch("/api/session", {
        method: "DELETE",
      });
    } catch (err) {
      console.warn("Logout request failed:", err);
      if (isNetworkError(err)) return false;
    }
    set({ user: null, status: "unauthenticated", unreadCount: 0 });
    return true;
  },
}));
