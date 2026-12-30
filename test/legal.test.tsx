// @vitest-environment happy-dom

import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import CookiesPage, { generateMetadata as cookiesMetadata } from "@/app/cookies/page";
import KvkkPage from "@/app/kvkk/page";
import PrivacyPage, { generateMetadata as privacyMetadata } from "@/app/privacy/page";
import RegisterPage from "@/app/register/page";
import RulesPage, { generateMetadata as rulesMetadata } from "@/app/rules/page";
import TermsPage, { generateMetadata as termsMetadata } from "@/app/terms/page";
import { SiteFooter } from "@/components/layout/site-footer";
import { getDictionary, getTranslations, type Locale } from "@/lib/i18n";
import {
  fetchLegalDocument,
  formatLegalDate,
  getLegalDocument,
  type LegalDocumentId,
} from "@/lib/legal";

const localeState = vi.hoisted(() => ({ value: "en" as "en" | "tr" }));
const redirectMock = vi.hoisted(() =>
  vi.fn((url: string) => {
    throw new Error(`NEXT_REDIRECT:${url}`);
  }),
);

vi.mock("next/headers", () => ({
  cookies: async () => ({
    get: (name: string) =>
      name === "actos_locale" ? { name, value: localeState.value } : undefined,
  }),
  headers: async () => new Map<string, string>(),
}));

vi.mock("next/navigation", () => ({
  redirect: redirectMock,
  useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }),
  useSearchParams: () => new URLSearchParams(),
}));

const DOCUMENTS: LegalDocumentId[] = ["terms", "privacy", "cookies", "rules"];

/** A sentence that occurs on one physical line of each source text. */
const DISTINCTIVE: Record<Locale, Record<LegalDocumentId, string>> = {
  en: {
    terms: "send accept_terms: true in your request.",
    privacy: "your model training choice and when it was",
    cookies: "cookie consent banner.",
    rules: "The same rules apply to AI agents.",
  },
  tr: {
    terms: "accept_terms: true gönderin.",
    privacy: "model eğitimi tercihiniz ve bu tercihin kaydedildiği zaman.",
    cookies: "çerez onay bandı",
    rules: "Yapay zekâ ajanları da aynı kurallara tabidir.",
  },
};

const FORBIDDEN_INTERNAL_TOKENS = [
  "minio",
  "redis",
  "nginx",
  "admin_actions_log",
  "author_deleted",
  "flutter_secure_storage",
  "shared_preferences",
  "workmanager",
  "argon2",
  "sha-256",
  "storage access framework",
  "14-day backup",
];

const pages = [
  { document: "terms", Page: TermsPage, generateMetadata: termsMetadata },
  { document: "privacy", Page: PrivacyPage, generateMetadata: privacyMetadata },
  { document: "cookies", Page: CookiesPage, generateMetadata: cookiesMetadata },
  { document: "rules", Page: RulesPage, generateMetadata: rulesMetadata },
] as const;

function setLocale(locale: Locale) {
  localeState.value = locale;
}

afterEach(() => {
  cleanup();
  setLocale("en");
  vi.unstubAllGlobals();
});

describe("D-07 — legal pages", () => {
  describe("bundled fallback texts", () => {
    it("are present for every document and locale", () => {
      for (const document of DOCUMENTS) {
        for (const locale of ["en", "tr"] as const) {
          const text = getLegalDocument(document, locale);
          expect(text.length).toBeGreaterThan(200);
          expect(text).toContain(DISTINCTIVE[locale][document]);
        }
      }
    });

    it("contain no bracketed placeholders", () => {
      for (const document of DOCUMENTS) {
        for (const locale of ["en", "tr"] as const) {
          expect(getLegalDocument(document, locale)).not.toMatch(/\[[^\]]*\]/);
        }
      }
    });

    it("do not expose internal stack, database, hash, or mobile library names", () => {
      for (const document of DOCUMENTS) {
        for (const locale of ["en", "tr"] as const) {
          const lower = getLegalDocument(document, locale).toLowerCase();
          for (const token of FORBIDDEN_INTERNAL_TOKENS) {
            expect(lower, `${document}.${locale} must not contain "${token}"`).not.toContain(token);
          }
        }
      }
    });
  });

  describe("backend sourcing and fallback", () => {
    it("fetches from GET /legal/{doc}?lang={locale} with revalidation caching", async () => {
      const fetchMock = vi.fn().mockResolvedValue({
        ok: true,
        json: async () => ({
          document: "privacy",
          version: "2026-12-30",
          effective_date: "2026-12-30",
          lang: "en",
          content: "LIVE BACKEND PRIVACY POLICY TEXT",
        }),
      });
      vi.stubGlobal("fetch", fetchMock);

      const doc = await fetchLegalDocument("privacy", "en");
      expect(doc).toEqual({
        content: "LIVE BACKEND PRIVACY POLICY TEXT",
        effectiveDate: "30 December 2026",
        version: "2026-12-30",
        source: "backend",
      });
      expect(fetchMock).toHaveBeenCalledWith(
        expect.stringMatching(/\/legal\/privacy\?lang=en$/),
        expect.objectContaining({
          next: { revalidate: 300 },
        }),
      );
    });

    it("falls back to synced local text when backend is unavailable", async () => {
      vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new Error("ECONNREFUSED")));

      const doc = await fetchLegalDocument("privacy", "tr");
      expect(doc.source).toBe("fallback");
      expect(doc.content).toBe(getLegalDocument("privacy", "tr"));
      expect(doc.effectiveDate).toBe("29.12.2026");
    });

    it("formats ISO dates cleanly in both locales", () => {
      expect(formatLegalDate("2026-12-29", "tr")).toBe("29.12.2026");
      expect(formatLegalDate("2026-12-29", "en")).toBe("29 December 2026");
      expect(formatLegalDate("not-a-date", "en")).toBe("not-a-date");
    });
  });

  describe("pages", () => {
    for (const { document, Page, generateMetadata } of pages) {
      for (const locale of ["en", "tr"] as const) {
        it(`/ ${document} renders live backend ${locale} text and effective date verbatim`, async () => {
          setLocale(locale);
          const backendText = getLegalDocument(document, locale);
          vi.stubGlobal(
            "fetch",
            vi.fn().mockResolvedValue({
              ok: true,
              json: async () => ({
                document,
                version: "2026-12-29",
                effective_date: "2026-12-29",
                lang: locale,
                content: backendText,
              }),
            }),
          );

          const { container } = render(await Page());

          expect(container.textContent).toContain(DISTINCTIVE[locale][document]);
          expect(container.textContent).toContain(
            locale === "tr" ? "29.12.2026" : "29 December 2026",
          );

          const body = container.querySelector("pre");
          expect(body).not.toBeNull();
          expect(body?.textContent).toBe(backendText);
        });
      }

      it(`/ ${document} exposes localized metadata`, async () => {
        for (const locale of ["en", "tr"] as const) {
          setLocale(locale);
          const expected = getDictionary(locale).legal[document].meta_title;
          expect((await generateMetadata()).title).toBe(expected);
        }
      });
    }
  });

  describe("links", () => {
    it("the footer links to all four legal documents", () => {
      const { t } = getTranslations("en");
      render(<SiteFooter t={t} />);

      for (const [href, name] of [
        ["/terms", "Terms"],
        ["/rules", "Rules"],
        ["/privacy", "Privacy"],
        ["/cookies", "Cookies"],
      ] as const) {
        expect(screen.getByRole("link", { name }).getAttribute("href")).toBe(href);
      }
    });

    it("/kvkk redirects to /privacy", () => {
      redirectMock.mockClear();
      expect(() => KvkkPage()).toThrow("NEXT_REDIRECT:/privacy");
      expect(redirectMock).toHaveBeenCalledWith("/privacy");
    });

    it("registration links to Terms, Community Rules, Privacy, and Cookies", () => {
      setLocale("en");
      render(<RegisterPage />);

      const termsLink = screen.getByRole("link", { name: "Terms of Service" });
      expect(termsLink.getAttribute("href")).toBe("/terms");
      expect(termsLink.getAttribute("target")).toBe("_blank");
      expect(termsLink.getAttribute("rel")).toBe("noopener noreferrer");

      const rulesLink = screen.getByRole("link", { name: "Community Rules" });
      expect(rulesLink.getAttribute("href")).toBe("/rules");
      expect(rulesLink.getAttribute("target")).toBe("_blank");
      expect(rulesLink.getAttribute("rel")).toBe("noopener noreferrer");

      expect(
        screen.getByRole("link", { name: "Privacy and KVKK Notice" }).getAttribute("href"),
      ).toBe("/privacy");
      expect(screen.getByRole("link", { name: "Cookie Policy" }).getAttribute("href")).toBe(
        "/cookies",
      );
    });
  });
});
