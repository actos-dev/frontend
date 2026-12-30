import type { Metadata } from "next";
import { LegalDocumentPage } from "@/components/legal/legal-document-page";
import { getDictionary, getServerLocale } from "@/lib/i18n";
import { fetchLegalDocument } from "@/lib/legal";

export async function generateMetadata(): Promise<Metadata> {
  const { legal } = getDictionary(await getServerLocale());
  const document = legal.cookies;
  return {
    title: document.meta_title,
    description: document.meta_description,
    openGraph: {
      title: document.meta_title,
      description: document.meta_description,
      type: "website",
      url: "/cookies",
    },
    twitter: {
      card: "summary_large_image",
      title: document.meta_title,
      description: document.meta_description,
    },
  };
}

/** ROADMAP.md D-07: the cookie policy, sourced from `GET /legal/cookies` with local fallback. */
export default async function CookiesPage() {
  const locale = await getServerLocale();
  const { legal } = getDictionary(locale);
  const doc = await fetchLegalDocument("cookies", locale);

  return (
    <LegalDocumentPage
      title={legal.cookies.title}
      lastUpdatedLabel={legal.last_updated}
      lastUpdated={doc.effectiveDate}
      note={legal.source_note}
      text={doc.content}
    />
  );
}
