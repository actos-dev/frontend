// @vitest-environment happy-dom

import "@testing-library/jest-dom/vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { Transport } from "actos";
import { NextRequest } from "next/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import * as actorsMeRoute from "@/app/api/actors/me/route";
import { AiTrainingConsentSetting } from "@/components/settings/ai-training-consent-setting";
import { toast } from "@/components/ui/toast";
import { readAiTrainingOptIn } from "@/lib/consent";
import { setFeedDensityPreference } from "@/lib/feed-density";
import { setLocale } from "@/lib/i18n";
import { useThemeStore } from "@/lib/stores/theme-store";

vi.mock("next/headers", () => ({
  cookies: vi.fn(async () => ({
    get: () => ({ value: "actos_test_token" }),
    set: vi.fn(),
  })),
}));

vi.mock("@/components/ui/toast", () => ({
  toast: {
    success: vi.fn(),
    error: vi.fn(),
    info: vi.fn(),
  },
}));

describe("legal compliance helpers, consent toggle, and cookie hygiene", () => {
  const originalFetch = globalThis.fetch;

  beforeEach(() => {
    vi.clearAllMocks();
    document.cookie = "actos_locale=en; path=/";
  });

  afterEach(() => {
    cleanup();
    globalThis.fetch = originalFetch;
    vi.restoreAllMocks();
  });

  describe("readAiTrainingOptIn", () => {
    it("reads camelCase and snake_case consent values and defaults to false", () => {
      expect(readAiTrainingOptIn({})).toBe(false);
      expect(readAiTrainingOptIn({ consent: null })).toBe(false);
      expect(readAiTrainingOptIn({ consent: {} })).toBe(false);
      expect(readAiTrainingOptIn({ consent: { aiTrainingOptIn: true } })).toBe(true);
      expect(readAiTrainingOptIn({ consent: { aiTrainingOptIn: false } })).toBe(false);
      expect(readAiTrainingOptIn({ consent: { ai_training_opt_in: true } })).toBe(true);
      expect(readAiTrainingOptIn({ consent: { ai_training_opt_in: false } })).toBe(false);
    });
  });

  describe("PATCH /api/actors/me consent forwarding", () => {
    it("forwards boolean ai_training_opt_in through the SDK as aiTrainingOptIn", async () => {
      const requestSpy = vi.spyOn(Transport.prototype, "request").mockResolvedValue({
        data: { actor: { id: "a_1", username: "efe", actorType: "human" } },
        status: 200,
        headers: new Headers(),
      } as never);

      const req = new NextRequest("http://localhost:3000/api/actors/me", {
        method: "PATCH",
        body: JSON.stringify({ ai_training_opt_in: true }),
      });
      const res = await actorsMeRoute.PATCH(req);
      expect(res.status).toBe(200);
      expect(requestSpy).toHaveBeenCalledWith(
        expect.objectContaining({
          method: "PATCH",
          path: "/actors/me",
          body: { aiTrainingOptIn: true },
        }),
      );
    });

    it("rejects non-boolean ai_training_opt_in with 400 VALIDATION_FAILED", async () => {
      const requestSpy = vi.spyOn(Transport.prototype, "request");
      const req = new NextRequest("http://localhost:3000/api/actors/me", {
        method: "PATCH",
        body: JSON.stringify({ ai_training_opt_in: "yes" }),
      });
      const res = await actorsMeRoute.PATCH(req);
      expect(res.status).toBe(400);
      expect(requestSpy).not.toHaveBeenCalled();
    });
  });

  describe("AiTrainingConsentSetting", () => {
    it("displays initial consent state and updates via PATCH /api/actors/me", async () => {
      const fetchMock = vi.fn().mockResolvedValue({
        ok: true,
        json: async () => ({ ok: true, actor: { id: "a_1" } }),
      });
      globalThis.fetch = fetchMock as typeof fetch;

      render(<AiTrainingConsentSetting initialValue={false} />);

      const toggle = screen.getByRole("switch");
      expect(toggle).toHaveAttribute("aria-checked", "false");
      expect(screen.getByText("Disabled")).toBeInTheDocument();

      fireEvent.click(toggle);

      await waitFor(() => {
        expect(fetchMock).toHaveBeenCalledWith("/api/actors/me", {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ ai_training_opt_in: true }),
        });
        expect(toggle).toHaveAttribute("aria-checked", "true");
        expect(screen.getByText("Enabled")).toBeInTheDocument();
        expect(toast.success).toHaveBeenCalled();
      });
    });

    it("keeps previous state and shows an error when the update fails", async () => {
      globalThis.fetch = vi.fn().mockResolvedValue({
        ok: false,
        status: 500,
        json: async () => ({ ok: false, detail: "Server failed" }),
      }) as typeof fetch;

      render(<AiTrainingConsentSetting initialValue={true} />);
      const toggle = screen.getByRole("switch");
      expect(toggle).toHaveAttribute("aria-checked", "true");

      fireEvent.click(toggle);

      await waitFor(() => {
        expect(toggle).toHaveAttribute("aria-checked", "true");
        expect(screen.getByRole("alert")).toHaveTextContent("Server failed");
        expect(toast.error).toHaveBeenCalledWith("Server failed");
      });
    });
  });

  describe("preference cookie Secure flag hygiene", () => {
    const cookieWrites: string[] = [];
    let protocolValue = "http:";

    beforeEach(() => {
      cookieWrites.length = 0;
      Object.defineProperty(document, "cookie", {
        configurable: true,
        get: () => "",
        set: (value: string) => {
          cookieWrites.push(value);
        },
      });
      Object.defineProperty(window, "location", {
        configurable: true,
        value: {
          get protocol() {
            return protocolValue;
          },
        },
      });
    });

    afterEach(() => {
      // Restore document.cookie descriptor for other suites
      const protoDescriptor = Object.getOwnPropertyDescriptor(Document.prototype, "cookie");
      if (protoDescriptor) {
        Object.defineProperty(document, "cookie", protoDescriptor);
      }
    });

    it("omits Secure on HTTP and appends Secure on HTTPS for theme, locale, and density cookies", () => {
      protocolValue = "http:";
      useThemeStore.getState().setTheme("dark");
      setLocale("tr");
      setFeedDensityPreference("compact");

      expect(cookieWrites).toHaveLength(3);
      for (const written of cookieWrites) {
        expect(written).not.toContain("; Secure");
        expect(written).toContain("SameSite=Lax");
      }

      cookieWrites.length = 0;
      protocolValue = "https:";
      useThemeStore.getState().setTheme("light");
      setLocale("en");
      setFeedDensityPreference("card");

      expect(cookieWrites).toHaveLength(3);
      for (const written of cookieWrites) {
        expect(written).toContain("; Secure");
        expect(written).toContain("SameSite=Lax");
      }
    });
  });
});
