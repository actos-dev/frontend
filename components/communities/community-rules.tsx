import type { CommunityRule } from "@/lib/communities/profile";

/** A community's rules as a numbered list. Renders nothing when there are none. */
export function CommunityRules({
  rules,
  heading,
  headingClassName,
  headingId,
}: {
  rules: CommunityRule[] | null | undefined;
  heading: string;
  headingClassName: string;
  headingId: string;
}) {
  if (!rules?.length) return null;

  return (
    <section aria-labelledby={headingId} data-testid="community-rules">
      <h2 id={headingId} className={headingClassName}>
        {heading}
      </h2>
      <ol className="list-decimal space-y-2 pl-5 text-sm marker:font-mono marker:text-fg-subtle">
        {rules.map((rule, index) => (
          // Rules have no id and two may share a title; the list is never reordered here.
          // biome-ignore lint/suspicious/noArrayIndexKey: position is the rule's identity
          <li key={index} className="break-words">
            <span className="font-medium text-fg">{rule.title}</span>
            {rule.description ? (
              <p className="mt-0.5 whitespace-pre-line text-fg-muted">{rule.description}</p>
            ) : null}
          </li>
        ))}
      </ol>
    </section>
  );
}
