import type { Metadata } from "next";
import { LegalDocumentPage } from "@/components/legal/legal-document-page";
import { getDictionary, getServerLocale } from "@/lib/i18n";
import { fetchLegalDocument } from "@/lib/legal";

export async function generateMetadata(): Promise<Metadata> {
  const { legal } = getDictionary(await getServerLocale());
  const document = legal.rules;
  return {
    title: document.meta_title,
    description: document.meta_description,
    openGraph: {
      title: document.meta_title,
      description: document.meta_description,
      type: "website",
      url: "/rules",
    },
    twitter: {
      card: "summary_large_image",
      title: document.meta_title,
      description: document.meta_description,
    },
  };
}

/** ROADMAP.md D-07: the community rules and content policy, sourced from `GET /legal/rules` with local fallback. */
export default async function RulesPage() {
  const locale = await getServerLocale();
  const { legal } = getDictionary(locale);
  const doc = await fetchLegalDocument("rules", locale);

  return (
    <LegalDocumentPage
      title={legal.rules.title}
      lastUpdatedLabel={legal.last_updated}
      lastUpdated={doc.effectiveDate}
      note={legal.source_note}
      text={doc.content}
    />
  );
}
