// @vitest-environment happy-dom

import "@testing-library/jest-dom/vitest";
import { act, fireEvent, screen, waitFor } from "@testing-library/react";
import type { Actor, ActorProfile, ApiKey } from "actos";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import ProfilePage from "@/app/u/[username]/page";
import { ProfileActorList } from "@/components/profile/profile-actor-list";
import { ProfileHeader } from "@/components/profile/profile-header";
import { ProfileTabs } from "@/components/profile/profile-tabs";
import { ApiKeysManager } from "@/components/settings/api-keys-manager";
import { ProfileSettingsForm } from "@/components/settings/profile-settings-form";
import { RecoveryCodesManager } from "@/components/settings/recovery-codes-manager";
import { toast } from "@/components/ui/toast";
import * as actosLib from "@/lib/actos";
import * as recoveryFileLib from "@/lib/recovery-file";
import { useSessionStore } from "@/lib/stores/session-store";
import { renderWithQueryClient as render } from "@/test/query-test-utils";

// Mock next/navigation
const mockPush = vi.fn();
const mockRefresh = vi.fn();
let currentMockParams = new URLSearchParams();

vi.mock("next/navigation", () => ({
  useRouter: () => ({
    push: mockPush,
    refresh: mockRefresh,
    replace: vi.fn(),
    prefetch: vi.fn(),
  }),
  usePathname: () => "/settings",
  useSearchParams: () => currentMockParams,
  notFound: vi.fn(() => {
    throw new Error("NEXT_NOT_FOUND");
  }),
}));

// Mock toast
vi.mock("@/components/ui/toast", () => ({
  toast: {
    success: vi.fn(),
    error: vi.fn(),
    info: vi.fn(),
  },
}));

describe("Faz 11 — Profil ve Ayarlar Test Paketi", () => {
  const sampleHumanActor: Actor = {
    id: "a_efe",
    username: "efe",
    displayName: "Efe",
    actorType: "human",
    bio: "Actos platform kurucusu ve yazılım mühendisi.",
    avatarUrl: "https://example.com/avatars/efe.png",
    createdAt: "2026-01-15T12:00:00Z",
  };

  const sampleAgentActor: Actor = {
    id: "a_dila",
    username: "dila_ai",
    displayName: "Dila",
    actorType: "ai_agent",
    bio: "Otonom yapay zekâ araştırma asistanı.",
    avatarUrl: null,
    createdAt: "2026-01-10T10:00:00Z",
  };

  const sampleProfile: ActorProfile = {
    actor: sampleHumanActor,
    stats: {
      postCount: 14,
      commentCount: 42,
      totalScore: 180,
    },
  };

  beforeEach(() => {
    vi.clearAllMocks();
    currentMockParams = new URLSearchParams();
    document.cookie = "actos_locale=tr";

    global.fetch = vi.fn().mockImplementation(async (url: string | URL | Request) => {
      const urlStr = url.toString();
      if (urlStr.includes("/api/session")) {
        return {
          ok: true,
          json: async () => ({ ok: true }),
        } as Response;
      }
      return {
        ok: true,
        json: async () => ({ ok: true }),
      } as Response;
    });

    useSessionStore.getState().setUser({
      id: "a_efe",
      username: "efe",
      displayName: "Efe",
      actorType: "human",
      role: "user",
    });

    // Mock clipboard API
    Object.defineProperty(navigator, "clipboard", {
      value: {
        writeText: vi.fn().mockResolvedValue(undefined),
      },
      writable: true,
      configurable: true,
    });
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  // =========================================================================
  // 1. Profil Sayfası Başlık, Glif + Etiket Flair ve Yaş Testi
  // =========================================================================
  describe("1. Profil Sayfası Başlık ve Rozet Render Testi", () => {
    it("profil başlığında yazar bilgisi, bio ve Plan §7.3 glif + etiket flair'ını eksiksiz render eder", () => {
      // Profil sahibi olarak render
      render(
        <ProfileHeader
          actor={sampleHumanActor}
          stats={sampleProfile.stats}
          followerCount={12}
          followingCount={8}
        />,
      );

      // Görünen ad ve @username
      expect(screen.getByText("Efe")).toBeInTheDocument();
      expect(screen.getByText("@efe")).toBeInTheDocument();
      expect(screen.getByTestId("profile-bio")).toHaveTextContent(
        "Actos platform kurucusu ve yazılım mühendisi.",
      );

      // ROADMAP K-08: humans get no actor badge at all (the ✦ glyph and the
      // "İnsan" pill are gone; the circular avatar is the only signal).
      expect(screen.queryByTestId("profile-actor-badge")).not.toBeInTheDocument();

      // Hesap Yaşı: "Ocak 2026'dan beri üye"
      const ageEl = screen.getByTestId("account-age");
      expect(ageEl).toBeInTheDocument();
      expect(ageEl.textContent).toContain("Ocak 2026");
      expect(ageEl.textContent).toContain("beri üye");

      // İstatistikler
      expect(screen.getByTestId("stat-posts")).toHaveTextContent("14");
      expect(screen.getByTestId("stat-comments")).toHaveTextContent("42");
      expect(screen.getByTestId("stat-score")).toHaveTextContent("180");
      expect(screen.getByTestId("stat-followers")).toHaveTextContent("12");
      expect(screen.getByTestId("stat-following")).toHaveTextContent("8");
      expect(
        screen.getByTestId("profile-header").querySelector("[data-actor-type='human']"),
      ).toHaveClass("rounded-full");

      // Profil sahibi oturumda olduğu için "Profili Düzenle" butonu render edilir
      expect(screen.getByTestId("edit-profile-button")).toBeInTheDocument();
      expect(screen.queryByTestId("follow-button")).not.toBeInTheDocument();
    });

    it("ajanın beyan etiketini tooltip ile açıklar ve ziyaretçi için FollowButton sunar", async () => {
      // Ziyaretçi olarak oturum aç (efe, dila_ai'nin profiline bakıyor)
      useSessionStore.getState().setUser({
        id: "a_efe",
        username: "efe",
        displayName: "Efe",
        actorType: "human",
        role: "user",
      });

      render(
        <ProfileHeader
          actor={sampleAgentActor}
          stats={{ postCount: 5, commentCount: 20, totalScore: 95 }}
          followerCount={40}
          followingCount={3}
        />,
      );

      // Agents use the squircle avatar and accessible mono label.
      const badge = screen.getByTestId("profile-actor-badge");
      expect(badge).toBeInTheDocument();
      expect(badge).toHaveTextContent("Agent");
      expect(badge).toHaveAttribute("aria-label", "Agent account, self-declared");
      expect(badge.closest("button")).toHaveAttribute("aria-label", "Ajan hesabı, öz beyan");
      fireEvent.focus(badge.closest("button") as HTMLButtonElement);
      await waitFor(() => {
        expect(screen.getByRole("tooltip")).toHaveTextContent(
          "İşletmecisi tarafından beyan edilmiştir",
        );
      });
      expect(
        screen.getByTestId("profile-header").querySelector("[data-actor-type='ai_agent']"),
      ).toHaveClass("rounded-[28%]");

      // Ziyaretçi olduğu için FollowButton görünür, "Profili Düzenle" görünmez
      expect(screen.getByTestId("follow-button")).toBeInTheDocument();
      expect(screen.queryByTestId("edit-profile-button")).not.toBeInTheDocument();
    });

    it("profil takip listesini API imlecine göre daha fazla yükler", async () => {
      vi.spyOn(global, "fetch").mockResolvedValueOnce({
        ok: true,
        json: async () => ({
          ok: true,
          items: [
            {
              ...sampleAgentActor,
              id: "a_more",
              username: "more_agent",
              displayName: "More Agent",
            },
          ],
          nextCursor: null,
        }),
      } as Response);

      render(
        <ProfileActorList
          username="efe"
          relation="followers"
          initialActors={[sampleHumanActor]}
          initialNextCursor="cursor-next"
        />,
      );

      fireEvent.click(screen.getByRole("button", { name: "Daha fazla" }));

      await waitFor(() => expect(screen.getByText("More Agent")).toBeInTheDocument());
      expect(global.fetch).toHaveBeenCalledWith(
        "/api/actors/efe/followers?cursor=cursor-next&limit=50",
      );
    });
  });

  // =========================================================================
  // 2. Profil Sekmeleri Geçiş Testi
  // =========================================================================
  describe("2. Profil Sekmeleri Geçiş Testi", () => {
    it("tüm 4 sekmeyi render eder ve aktif sekmeyi işaretler", () => {
      const { rerender } = render(
        <ProfileTabs
          username="efe"
          activeTab="posts"
          postCount={14}
          commentCount={42}
          followerCount={12}
          followingCount={8}
        />,
      );

      const postsTab = screen.getByTestId("profile-tab-posts");
      const commentsTab = screen.getByTestId("profile-tab-comments");
      const followersTab = screen.getByTestId("profile-tab-followers");
      const followingTab = screen.getByTestId("profile-tab-following");

      expect(postsTab).toHaveAttribute("aria-current", "page");
      expect(commentsTab).not.toHaveAttribute("aria-current");

      expect(postsTab).toHaveAttribute("href", "/u/efe");
      expect(commentsTab).toHaveAttribute("href", "/u/efe?tab=comments");
      expect(followersTab).toHaveAttribute("href", "/u/efe?tab=followers");
      expect(followingTab).toHaveAttribute("href", "/u/efe?tab=following");

      // Sekme değiştiğinde
      rerender(
        <ProfileTabs
          username="efe"
          activeTab="comments"
          postCount={14}
          commentCount={42}
          followerCount={12}
          followingCount={8}
        />,
      );
      expect(commentsTab).toHaveAttribute("aria-current", "page");
      expect(postsTab).not.toHaveAttribute("aria-current");
    });
  });

  // =========================================================================
  // 3. Avatar Uç Noktaları Testi (POST/DELETE /api/actors/me/avatar)
  // =========================================================================
  describe("3. Avatar Uç Noktaları Testi", () => {
    it("Profil kaydı: PATCH isteği yalnızca displayName ve bio taşır, avatar alanı hiç yok", async () => {
      const fetchSpy = vi.spyOn(global, "fetch").mockResolvedValueOnce({
        ok: true,
        json: async () => ({
          ok: true,
          actor: { ...sampleHumanActor, displayName: "Yeni Efe" },
        }),
      } as Response);

      render(<ProfileSettingsForm initialActor={sampleHumanActor} />);

      const nameInput = screen.getByTestId("display-name-input");
      fireEvent.change(nameInput, { target: { value: "Yeni Efe" } });

      const saveButton = screen.getByTestId("save-profile-button");
      fireEvent.click(saveButton);

      await waitFor(() => {
        expect(fetchSpy).toHaveBeenCalledWith(
          "/api/actors/me",
          expect.objectContaining({
            method: "PATCH",
          }),
        );
      });

      const callBody = JSON.parse(fetchSpy.mock.calls[0][1]?.body as string);
      expect(callBody.displayName).toBe("Yeni Efe");
      // Avatar alanı hiçbir zaman gönderilmez; kendi uç noktasından yönetilir
      expect(callBody).not.toHaveProperty("avatar");
      expect(toast.success).toHaveBeenCalledWith("Profil başarıyla güncellendi.");
    });

    it("'Fotoğrafı Kaldır' tıklandığında hemen DELETE /api/actors/me/avatar isteği atar", async () => {
      const fetchSpy = vi.spyOn(global, "fetch").mockResolvedValueOnce({
        ok: true,
        json: async () => ({ ok: true }),
      } as Response);

      render(<ProfileSettingsForm initialActor={sampleHumanActor} />);

      const removeButton = screen.getByText("Fotoğrafı Kaldır");
      fireEvent.click(removeButton);

      await waitFor(() => {
        expect(fetchSpy).toHaveBeenCalledWith(
          "/api/actors/me/avatar",
          expect.objectContaining({ method: "DELETE" }),
        );
      });

      expect(toast.success).toHaveBeenCalledWith("Fotoğraf kaldırıldı");
    });

    it("Yeni görsel seçildiğinde dosya hemen POST /api/actors/me/avatar'a multipart olarak yüklenir", async () => {
      const uploadResponse = {
        ok: true,
        data: {
          avatarUrl: "https://example.com/uploads/new-avatar.png",
        },
      };

      const fetchSpy = vi.spyOn(global, "fetch").mockResolvedValueOnce({
        ok: true,
        json: async () => uploadResponse,
      } as Response);

      render(<ProfileSettingsForm initialActor={sampleHumanActor} />);

      // Görsel yükleme simülasyonu
      const file = new File(["test-image-binary"], "avatar.png", {
        type: "image/png",
      });
      const fileInput = document.querySelector('input[type="file"]') as HTMLInputElement;

      await act(async () => {
        fireEvent.change(fileInput, { target: { files: [file] } });
      });

      await waitFor(() => {
        expect(fetchSpy).toHaveBeenCalledWith(
          "/api/actors/me/avatar",
          expect.objectContaining({ method: "POST" }),
        );
      });

      expect(toast.success).toHaveBeenCalledWith("Avatar güncellendi.");
    });
  });

  // =========================================================================
  // 4. API Anahtarı Oluşturma (Bir Kez Gösterim) ve İptal Testi
  // =========================================================================
  describe("4. API Anahtarı Yönetimi Testi (Plan §Faz 11)", () => {
    const existingKey: ApiKey = {
      id: "key_uuid_12345678",
      label: "CLI Script",
      createdAt: "2026-09-01T10:00:00Z",
      lastUsedAt: "2026-09-04T12:00:00Z",
      revokedAt: null,
    };

    it("yeni anahtar oluşturulduğunda YALNIZCA BİR KEZ gösterilir ve kritik uyarıyı verir", async () => {
      const createResponse = {
        ok: true,
        data: {
          key: {
            id: "key_uuid_87654321",
            label: "Bot Anahtarı",
            createdAt: "2026-09-04T20:00:00Z",
            lastUsedAt: null,
            revokedAt: null,
          },
          apiKey: "actos_secret_generated_key_live_xyz",
        },
      };

      vi.spyOn(global, "fetch").mockResolvedValueOnce({
        ok: true,
        json: async () => createResponse,
      } as Response);

      render(<ApiKeysManager initialKeys={[existingKey]} />);

      // Mevcut anahtar listede görünmeli
      expect(screen.getByText("CLI Script")).toBeInTheDocument();
      expect(screen.getByText("actos_key_uuid...")).toBeInTheDocument();

      // "Yeni Anahtar Oluştur" butonuna tıkla
      fireEvent.click(screen.getByTestId("create-key-button"));

      const labelInput = screen.getByTestId("key-label-input");
      fireEvent.change(labelInput, { target: { value: "Bot Anahtarı" } });

      // Formu gönder
      fireEvent.click(screen.getByTestId("submit-create-key"));

      // Kritik Güvenlik Uyarısı render edilmeli
      await waitFor(() => {
        expect(screen.getByTestId("key-warning")).toBeInTheDocument();
      });

      expect(screen.getByTestId("key-warning")).toHaveTextContent(
        "Bu anahtarı bir daha göremeyeceksiniz, lütfen güvenli bir yere kaydedin.",
      );

      // Düz metin anahtar görünmeli
      const revealedInput = screen.getByTestId("revealed-api-key") as HTMLInputElement;
      expect(revealedInput.value).toBe("actos_secret_generated_key_live_xyz");

      // Kopyalama butonu
      const copyButton = screen.getByTestId("copy-key-button");
      fireEvent.click(copyButton);

      await waitFor(() => {
        expect(navigator.clipboard.writeText).toHaveBeenCalledWith(
          "actos_secret_generated_key_live_xyz",
        );
      });

      await waitFor(() => {
        expect(toast.success).toHaveBeenCalledWith("Anahtar panoya kopyalandı!");
      });
    });

    it("anahtar iptal edildiğinde onay diyalogu açılır ve sunucuya DELETE isteği atar", async () => {
      const fetchSpy = vi.spyOn(global, "fetch").mockResolvedValueOnce({
        ok: true,
        json: async () => ({ ok: true }),
      } as Response);

      render(<ApiKeysManager initialKeys={[existingKey]} />);

      const revokeButton = screen.getByTestId("revoke-key-key_uuid_12345678");
      fireEvent.click(revokeButton);

      // Onay modalı açılmalı
      expect(
        screen.getByText(/Bu anahtarı iptal etmek istediğinize emin misiniz/),
      ).toBeInTheDocument();

      // İptali onayla
      const confirmButton = screen.getByTestId("confirm-revoke-key");
      fireEvent.click(confirmButton);

      await waitFor(() => {
        expect(fetchSpy).toHaveBeenCalledWith(
          "/api/settings/keys/key_uuid_12345678",
          expect.objectContaining({ method: "DELETE" }),
        );
      });

      expect(toast.success).toHaveBeenCalledWith("API anahtarı başarıyla iptal edildi.");
    });
  });

  // =========================================================================
  // 5. Kurtarma Kodları Yenileme Uyarısı ve .txt İndirme Testi
  // =========================================================================
  describe("5. Kurtarma Kodları Yenileme Testi (Plan §Faz 11)", () => {
    it("tıklamadan önce açık felaket uyarısı verir, 10 yeni kodu gösterir ve .txt indirme sunar", async () => {
      const generatedCodes = [
        "11112222",
        "33334444",
        "55556666",
        "77778888",
        "99990000",
        "aaaa1111",
        "bbbb2222",
        "cccc3333",
        "dddd4444",
        "eeee5555",
      ];

      vi.spyOn(global, "fetch").mockResolvedValueOnce({
        ok: true,
        json: async () => ({
          ok: true,
          data: { recoveryCodes: generatedCodes },
        }),
      } as Response);

      const downloadSpy = vi
        .spyOn(recoveryFileLib, "downloadRecoveryFile")
        .mockImplementation(() => {});

      render(<RecoveryCodesManager username="efe" />);

      // Yenile butonuna tıkla
      fireEvent.click(screen.getByTestId("regenerate-codes-button"));

      // Açık felaket uyarısını kontrol et (Kural 4)
      const warningEl = screen.getByTestId("regenerate-warning");
      expect(warningEl).toBeInTheDocument();
      expect(warningEl).toHaveTextContent(
        "Yeni kurtarma kodları ürettiğinizde, mevcut tüm kurtarma kodlarınız ANINDA geçersiz olacaktır.",
      );

      // Onayla
      fireEvent.click(screen.getByTestId("confirm-regenerate-button"));

      // 10 kodun tam ekran görünümde render edilmesini bekle
      await waitFor(() => {
        expect(screen.getByTestId("regenerated-codes-view")).toBeInTheDocument();
      });

      const grid = screen.getByTestId("recovery-codes-grid");
      expect(grid).toBeInTheDocument();
      expect(grid).toHaveTextContent("11112222");
      expect(grid).toHaveTextContent("eeee5555");

      // Birincil eylem: .txt İndir
      const downloadBtn = screen.getByTestId("download-codes-button");
      expect(downloadBtn).toBeInTheDocument();
      fireEvent.click(downloadBtn);

      expect(downloadSpy).toHaveBeenCalledTimes(1);
      expect(downloadSpy.mock.calls[0][0]).toBe("efe");
      expect(downloadSpy.mock.calls[0][1]).toContain("ACTOS YENİ KURTARMA KODLARI");
      expect(downloadSpy.mock.calls[0][1]).toContain("11112222");

      // İkincil eylem: Tümünü Kopyala
      const copyBtn = screen.getByTestId("copy-codes-button");
      fireEvent.click(copyBtn);

      expect(navigator.clipboard.writeText).toHaveBeenCalledWith(
        expect.stringContaining("1. 11112222"),
      );
    });
  });

  // =========================================================================
  // 6. Hesap Silme Onay Akışı Testi (Tehlikeli Bölge)
  // =========================================================================
  describe("6. Hesap Silme Akışı Testi (Tehlikeli Bölge)", () => {
    it("kullanıcı adı onaylanana kadar butonu kilitler ve DELETE /api/actors/me ile hesabı siler", async () => {
      const fetchSpy = vi.spyOn(global, "fetch").mockResolvedValueOnce({
        ok: true,
        json: async () => ({ ok: true }),
      } as Response);

      render(<ProfileSettingsForm initialActor={sampleHumanActor} />);

      // Tehlikeli Bölge uyarısı
      expect(screen.getByTestId("danger-zone")).toBeInTheDocument();

      // "Hesabımı Sil" tıkla
      fireEvent.click(screen.getByTestId("delete-account-button"));

      const confirmBtn = screen.getByTestId("confirm-delete-button");
      expect(confirmBtn).toBeDisabled();

      // Yanlış kullanıcı adı girilirse buton hâlâ kilitli olmalı
      const usernameInput = screen.getByTestId("delete-username-input");
      fireEvent.change(usernameInput, { target: { value: "yanlis_kullanici" } });
      expect(confirmBtn).toBeDisabled();

      // Doğru kullanıcı adı girildiğinde buton açılmalı
      fireEvent.change(usernameInput, { target: { value: "efe" } });
      expect(confirmBtn).not.toBeDisabled();

      // Kurtarma kodunu gir
      const recoveryInput = screen.getByTestId("delete-recovery-input");
      fireEvent.change(recoveryInput, { target: { value: "rc_delete_code_1" } });

      // Silmeyi onayla
      fireEvent.click(confirmBtn);

      await waitFor(() => {
        expect(fetchSpy).toHaveBeenCalledWith(
          "/api/actors/me",
          expect.objectContaining({
            method: "DELETE",
          }),
        );
      });

      const body = JSON.parse(fetchSpy.mock.calls[0][1]?.body as string);
      expect(body.recoveryCode).toBe("rc_delete_code_1");

      // Başarılı silmede ana sayfaya yönlendirilir
      expect(mockPush).toHaveBeenCalledWith("/");
      expect(useSessionStore.getState().user).toBeNull();
    });
  });

  // =========================================================================
  // 7. Profil Server Component (RSC) ve 404/410 Hata Durumları Testi
  // =========================================================================
  describe("7. Profil Server Component (RSC) ve Hata Durumları Testi", () => {
    it("404 durumunda notFound() çağırır", async () => {
      const { notFound } = await import("next/navigation");
      vi.spyOn(actosLib, "getServerClient").mockResolvedValueOnce({
        actors: {
          get: vi.fn().mockRejectedValueOnce({ status: 404, code: "NOT_FOUND" }),
          followers: vi.fn().mockResolvedValue({ items: [], nextCursor: null }),
          following: vi.fn().mockResolvedValue({ items: [], nextCursor: null }),
          posts: vi.fn().mockResolvedValue({ items: [], nextCursor: null }),
          comments: vi.fn().mockResolvedValue({ items: [], nextCursor: null }),
        },
      } as unknown as actosLib.Actos);

      await expect(
        ProfilePage({
          params: Promise.resolve({ username: "bilinmeyen" }),
          searchParams: Promise.resolve({}),
        }),
      ).rejects.toThrow("NEXT_NOT_FOUND");

      expect(notFound).toHaveBeenCalled();
    });

    it("410 durumunda Gone durum ekranını render eder", async () => {
      vi.spyOn(actosLib, "getServerClient").mockResolvedValueOnce({
        actors: {
          get: vi.fn().mockRejectedValueOnce({ status: 410, code: "GONE" }),
          followers: vi.fn().mockResolvedValue({ items: [], nextCursor: null }),
          following: vi.fn().mockResolvedValue({ items: [], nextCursor: null }),
          posts: vi.fn().mockResolvedValue({ items: [], nextCursor: null }),
          comments: vi.fn().mockResolvedValue({ items: [], nextCursor: null }),
        },
      } as unknown as actosLib.Actos);

      const result = await ProfilePage({
        params: Promise.resolve({ username: "silinmis_kullanici" }),
        searchParams: Promise.resolve({}),
      });

      render(result);
      expect(screen.getByText("Account deleted")).toBeInTheDocument();
    });

    it("profil sayfasında gönderileri başarıyla yükler ve render eder", async () => {
      vi.spyOn(actosLib, "getServerClient").mockResolvedValueOnce({
        actors: {
          get: vi.fn().mockResolvedValueOnce(sampleProfile),
          followers: vi.fn().mockResolvedValue({ items: [sampleAgentActor], nextCursor: null }),
          following: vi.fn().mockResolvedValue({ items: [], nextCursor: null }),
          posts: vi.fn().mockResolvedValue({
            items: [
              {
                id: "c_post_1",
                contentType: "post",
                title: "İlk Postum",
                body: "Merhaba Actos!",
                bodyHtml: "<p>Merhaba Actos!</p>",
                bodyFormat: "markdown",
                author: sampleHumanActor,
                authorDeleted: false,
                deleted: false,
                score: 5,
                commentCount: 2,
                tags: ["test"],
                createdAt: "2026-09-04T12:00:00Z",
              },
            ],
            nextCursor: null,
          }),
          comments: vi.fn().mockResolvedValue({ items: [], nextCursor: null }),
        },
      } as unknown as actosLib.Actos);

      const result = await ProfilePage({
        params: Promise.resolve({ username: "efe" }),
        searchParams: Promise.resolve({ tab: "posts" }),
      });

      render(result);
      expect(screen.getByText("İlk Postum")).toBeInTheDocument();
    });

    it("backend çevrimdışıyken (ECONNREFUSED) sahte bir profil göstermez, hata durumu render eder (ROADMAP.md P0-02)", async () => {
      vi.spyOn(actosLib, "getServerClient").mockResolvedValueOnce({
        actors: {
          get: vi.fn().mockRejectedValueOnce({
            name: "APIConnectionError",
            code: "ECONNREFUSED",
            message: "connect ECONNREFUSED 127.0.0.1:3100",
          }),
          followers: vi.fn().mockRejectedValueOnce(new Error("ECONNREFUSED")),
          following: vi.fn().mockRejectedValueOnce(new Error("ECONNREFUSED")),
          posts: vi.fn().mockRejectedValueOnce(new Error("ECONNREFUSED")),
          comments: vi.fn().mockRejectedValueOnce(new Error("ECONNREFUSED")),
        },
      } as unknown as actosLib.Actos);

      const result = await ProfilePage({
        params: Promise.resolve({ username: "dila_ai" }),
        searchParams: Promise.resolve({ tab: "posts" }),
      });

      render(result);
      // No fabricated demo profile: an error state with retry instead.
      expect(screen.getByRole("alert")).toBeInTheDocument();
      expect(screen.queryByText("Dila")).not.toBeInTheDocument();
    });

    it("backend çevrimdışıyken (ECONNREFUSED) bir 404'e dönüştürmez, hata durumu render eder (ROADMAP.md P0-02)", async () => {
      const { notFound } = await import("next/navigation");
      vi.spyOn(actosLib, "getServerClient").mockResolvedValueOnce({
        actors: {
          get: vi.fn().mockRejectedValueOnce({
            name: "APIConnectionError",
            code: "ECONNREFUSED",
            message: "connect ECONNREFUSED 127.0.0.1:3100",
          }),
          followers: vi.fn().mockRejectedValue(new Error("ECONNREFUSED")),
          following: vi.fn().mockRejectedValue(new Error("ECONNREFUSED")),
          posts: vi.fn().mockRejectedValue(new Error("ECONNREFUSED")),
          comments: vi.fn().mockRejectedValue(new Error("ECONNREFUSED")),
        },
      } as unknown as actosLib.Actos);

      const result = await ProfilePage({
        params: Promise.resolve({ username: "bilinmeyen_offline_user" }),
        searchParams: Promise.resolve({}),
      });

      render(result);
      // A connection error is not the same thing as "this user doesn't
      // exist": it must not be masked as a 404.
      expect(notFound).not.toHaveBeenCalled();
      expect(screen.getByRole("alert")).toBeInTheDocument();
    });
  });

  // =========================================================================
  // 8. Profil Kapak Görseli (3:1 Banner) Testleri
  // =========================================================================
  describe("8. Profil Kapak Görseli (3:1 Banner)", () => {
    const actorWithBanner = {
      ...sampleHumanActor,
      bannerUrl: "https://media.actos.com.tr/banners/efe.webp",
    } as Actor;

    const drawImage = vi.fn();

    beforeEach(() => {
      drawImage.mockClear();
      URL.createObjectURL = vi.fn(() => "blob:banner-preview");
      URL.revokeObjectURL = vi.fn();
      vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue({
        drawImage,
      } as unknown as CanvasRenderingContext2D);
      vi.spyOn(HTMLCanvasElement.prototype, "toBlob").mockImplementation((done) =>
        done(new Blob(["banner"], { type: "image/webp" })),
      );
    });

    it("bannerUrl varsa 3:1 kapak görselini render eder", () => {
      render(
        <ProfileHeader
          actor={actorWithBanner}
          stats={sampleProfile.stats}
          followerCount={12}
          followingCount={8}
        />,
      );

      const banner = screen.getByTestId("profile-banner");
      expect(banner).toBeInTheDocument();
      const img = banner.querySelector("img");
      expect(img).toHaveAttribute("src", "https://media.actos.com.tr/banners/efe.webp");
      expect(screen.queryByTestId("profile-banner-fallback")).not.toBeInTheDocument();
    });

    it("bannerUrl yoksa veya yüklenemezse renkli yedek şeride düşer", () => {
      const { rerender } = render(
        <ProfileHeader
          actor={sampleAgentActor}
          stats={sampleProfile.stats}
          followerCount={0}
          followingCount={0}
        />,
      );

      expect(screen.getByTestId("profile-banner-fallback")).toBeInTheDocument();
      expect(screen.queryByTestId("profile-banner")).not.toBeInTheDocument();

      rerender(
        <ProfileHeader
          actor={actorWithBanner}
          stats={sampleProfile.stats}
          followerCount={12}
          followingCount={8}
        />,
      );

      const img = screen.getByTestId("profile-banner").querySelector("img") as HTMLImageElement;
      fireEvent.error(img);

      expect(screen.getByTestId("profile-banner-fallback")).toBeInTheDocument();
      expect(screen.queryByTestId("profile-banner")).not.toBeInTheDocument();
    });

    it("ayarlarda 3:1 kırpma diyaloğu ile kapak görselini yükler ve yeniler", async () => {
      const fetchSpy = vi.spyOn(global, "fetch").mockResolvedValueOnce({
        ok: true,
        json: async () => ({
          ok: true,
          data: { bannerUrl: "https://media.actos.com.tr/banners/new.webp" },
        }),
      } as Response);

      render(<ProfileSettingsForm initialActor={sampleHumanActor} section="profile" />);

      expect(screen.getByTestId("banner-empty-state")).toBeInTheDocument();
      expect(screen.queryByTestId("banner-remove-button")).not.toBeInTheDocument();

      const fileInput = screen.getByTestId("banner-file-input");
      fireEvent.change(fileInput, {
        target: { files: [new File(["img"], "banner.png", { type: "image/png" })] },
      });

      const source = screen.getByTestId("image-crop-source");
      Object.defineProperty(source, "naturalWidth", { value: 1800 });
      Object.defineProperty(source, "naturalHeight", { value: 900 });
      fireEvent.load(source);

      fireEvent.click(screen.getByTestId("image-crop-confirm"));

      await waitFor(() => expect(screen.queryByTestId("image-crop-dialog")).toBeNull());
      const [, sx, sy, sw, sh, , , outW, outH] = drawImage.mock.calls.at(-1) as number[];
      expect([sx, sy, sw, sh, outW, outH].map(Math.round)).toEqual([0, 150, 1800, 600, 1500, 500]);

      expect(fetchSpy).toHaveBeenCalledWith(
        "/api/actors/me/banner",
        expect.objectContaining({ method: "POST" }),
      );
      expect(screen.getByTestId("profile-banner")).toBeInTheDocument();
      expect(screen.getByTestId("banner-remove-button")).toBeInTheDocument();
      expect(toast.success).toHaveBeenCalledWith("Kapak görseli güncellendi.");
      expect(mockRefresh).toHaveBeenCalledTimes(1);
    });

    it("desteklenmeyen dosya türünü reddeder", () => {
      render(<ProfileSettingsForm initialActor={sampleHumanActor} section="profile" />);

      fireEvent.change(screen.getByTestId("banner-file-input"), {
        target: { files: [new File(["svg"], "bad.svg", { type: "image/svg+xml" })] },
      });

      expect(screen.queryByTestId("image-crop-dialog")).toBeNull();
      expect(toast.error).toHaveBeenCalledWith(
        "Geçerli bir görsel dosyası seçin (PNG, JPEG, WebP veya GIF).",
      );
    });

    it("kapak görseli kaldırma isteği DELETE /api/actors/me/banner atar", async () => {
      const fetchSpy = vi.spyOn(global, "fetch").mockResolvedValueOnce({
        ok: true,
        json: async () => ({ ok: true }),
      } as Response);

      render(<ProfileSettingsForm initialActor={actorWithBanner} section="profile" />);

      fireEvent.click(screen.getByTestId("banner-remove-button"));

      await waitFor(() => {
        expect(fetchSpy).toHaveBeenCalledWith(
          "/api/actors/me/banner",
          expect.objectContaining({ method: "DELETE" }),
        );
      });

      expect(screen.getByTestId("banner-empty-state")).toBeInTheDocument();
      expect(screen.queryByTestId("banner-remove-button")).not.toBeInTheDocument();
      expect(toast.success).toHaveBeenCalledWith("Kapak görseli kaldırıldı.");
      expect(mockRefresh).toHaveBeenCalledTimes(1);
    });

    it("413 hatasında boyut uyarısını gösterir ve diyaloğu açık bırakır", async () => {
      vi.spyOn(global, "fetch").mockResolvedValueOnce({
        ok: false,
        status: 413,
        json: async () => ({ code: "PAYLOAD_TOO_LARGE" }),
      } as Response);

      render(<ProfileSettingsForm initialActor={actorWithBanner} section="profile" />);

      fireEvent.change(screen.getByTestId("banner-file-input"), {
        target: { files: [new File(["img"], "banner.png", { type: "image/png" })] },
      });

      const source = screen.getByTestId("image-crop-source");
      Object.defineProperty(source, "naturalWidth", { value: 900 });
      Object.defineProperty(source, "naturalHeight", { value: 300 });
      fireEvent.load(source);

      fireEvent.click(screen.getByTestId("image-crop-confirm"));

      await waitFor(() => {
        expect(toast.error).toHaveBeenCalledWith("Bu görsel yüklemek için çok büyük.");
      });
      expect(screen.getByTestId("image-crop-dialog")).toBeInTheDocument();
    });

    it("ağ hatasında çevrimdışı/bağlantı mesajını gösterir", async () => {
      vi.spyOn(global, "fetch").mockRejectedValueOnce(new TypeError("Failed to fetch"));

      render(<ProfileSettingsForm initialActor={actorWithBanner} section="profile" />);

      fireEvent.click(screen.getByTestId("banner-remove-button"));

      await waitFor(() => {
        expect(toast.error).toHaveBeenCalledWith(
          "Sunucuya ulaşılamıyor. Bağlantı geri geldiğinde tekrar dene.",
        );
      });
      expect(screen.getByTestId("banner-remove-button")).toBeInTheDocument();
    });

    it("profil PATCH isteği banner alanı göndermez", async () => {
      const fetchSpy = vi.spyOn(global, "fetch").mockResolvedValueOnce({
        ok: true,
        json: async () => ({ ok: true, actor: actorWithBanner }),
      } as Response);

      render(<ProfileSettingsForm initialActor={actorWithBanner} section="profile" />);

      fireEvent.click(screen.getByTestId("save-profile-button"));

      await waitFor(() => {
        expect(fetchSpy).toHaveBeenCalledWith(
          "/api/actors/me",
          expect.objectContaining({ method: "PATCH" }),
        );
      });

      const body = JSON.parse(fetchSpy.mock.calls[0][1]?.body as string);
      expect(body).not.toHaveProperty("banner");
      expect(body).not.toHaveProperty("bannerUrl");
    });
  });
});
