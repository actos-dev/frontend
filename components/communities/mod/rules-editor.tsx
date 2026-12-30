"use client";

import { ArrowDown, ArrowUp, Loader2, Plus, Trash2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { toast } from "@/components/ui/toast";
import {
  COMMUNITY_MAX_RULES,
  COMMUNITY_RULE_DESCRIPTION_MAX,
  COMMUNITY_RULE_TITLE_MAX,
} from "@/lib/backend-limits";
import {
  type CommunityRule,
  characterCount,
  parseRules,
  ruleIssues,
} from "@/lib/communities/profile";
import { networkAwareMessage } from "@/lib/connectivity";
import { mapErrorCodeToMessage } from "@/lib/error-codes";
import { useTranslation } from "@/lib/i18n";

interface DraftRule {
  key: number;
  title: string;
  description: string;
}

function draftsOf(rules: CommunityRule[], nextKey: () => number): DraftRule[] {
  return rules.map((rule) => ({
    key: nextKey(),
    title: rule.title,
    description: rule.description ?? "",
  }));
}

function serialize(rules: { title: string; description: string | null }[]): string {
  return JSON.stringify(rules.map((rule) => [rule.title, rule.description ?? ""]));
}

/** Add, edit, reorder and remove rules. Saving replaces the whole list. */
export function RulesEditor({
  communityName,
  initialRules,
}: {
  communityName: string;
  initialRules: CommunityRule[];
}) {
  const { t, locale } = useTranslation();
  const router = useRouter();
  const keys = useRef(0);
  const nextKey = () => keys.current++;
  const [drafts, setDrafts] = useState(() => draftsOf(initialRules, nextKey));
  const [saved, setSaved] = useState(() => serialize(initialRules));
  const [saving, setSaving] = useState(false);
  const [showRequired, setShowRequired] = useState(false);

  const dirty = serialize(drafts) !== saved;

  const update = (key: number, patch: Partial<DraftRule>) => {
    setDrafts((current) =>
      current.map((rule) => (rule.key === key ? { ...rule, ...patch } : rule)),
    );
  };

  const move = (index: number, offset: -1 | 1) => {
    setDrafts((current) => {
      const next = [...current];
      const [rule] = next.splice(index, 1);
      if (rule) next.splice(index + offset, 0, rule);
      return next;
    });
  };

  const save = async (event: React.FormEvent) => {
    event.preventDefault();
    const rules = parseRules(drafts.map(({ title, description }) => ({ title, description })));
    if (!rules) {
      setShowRequired(true);
      toast.error(t("communities.mod.settings.rules_invalid"));
      return;
    }
    setSaving(true);
    try {
      const res = await fetch(`/api/communities/${encodeURIComponent(communityName)}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ rules }),
      });
      if (!res.ok) {
        const data = await res.json().catch(() => null);
        toast.error(
          data?.code
            ? mapErrorCodeToMessage(data.code, locale)
            : t("communities.mod.settings.rules_save_failed"),
        );
        return;
      }
      setDrafts(draftsOf(rules, nextKey));
      setSaved(serialize(rules));
      setShowRequired(false);
      toast.success(t("communities.mod.settings.rules_saved"));
      router.refresh();
    } catch (error) {
      toast.error(networkAwareMessage(error, t, t("communities.mod.settings.rules_save_failed")));
    } finally {
      setSaving(false);
    }
  };

  return (
    <form
      onSubmit={save}
      noValidate
      className="space-y-3 border-t border-border pt-5"
      data-testid="rules-editor"
    >
      <div>
        <h3 className="text-xs font-semibold uppercase tracking-wider text-fg-subtle">
          {t("communities.mod.settings.rules_title")}
        </h3>
        <p className="mt-1 text-xs text-fg-muted">
          {t("communities.mod.settings.rules_hint", {
            count: COMMUNITY_MAX_RULES,
            title: COMMUNITY_RULE_TITLE_MAX,
            description: COMMUNITY_RULE_DESCRIPTION_MAX,
          })}
        </p>
      </div>

      {drafts.length === 0 ? (
        <p className="text-sm text-fg-muted">{t("communities.mod.settings.rules_empty")}</p>
      ) : (
        <ol className="space-y-3">
          {drafts.map((rule, index) => {
            const number = index + 1;
            // A missing title is only reported after a save attempt; length limits at once.
            const issues = ruleIssues(rule).filter(
              (issue) => issue !== "title_required" || showRequired,
            );
            const titleId = `rule-title-${rule.key}`;
            const descriptionId = `rule-description-${rule.key}`;
            const errorId = `rule-error-${rule.key}`;
            return (
              <li
                key={rule.key}
                data-testid="rule-item"
                className="space-y-2 rounded-lg border border-border p-3"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-mono text-xs text-fg-subtle">
                    {t("communities.mod.settings.rule_number", { number })}
                  </span>
                  <div className="flex gap-1">
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon"
                      disabled={saving || index === 0}
                      aria-label={t("communities.mod.settings.rule_move_up", { number })}
                      onClick={() => move(index, -1)}
                    >
                      <ArrowUp aria-hidden="true" />
                    </Button>
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon"
                      disabled={saving || index === drafts.length - 1}
                      aria-label={t("communities.mod.settings.rule_move_down", { number })}
                      onClick={() => move(index, 1)}
                    >
                      <ArrowDown aria-hidden="true" />
                    </Button>
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon"
                      disabled={saving}
                      aria-label={t("communities.mod.settings.rule_remove", { number })}
                      onClick={() =>
                        setDrafts((current) => current.filter((item) => item.key !== rule.key))
                      }
                    >
                      <Trash2 aria-hidden="true" />
                    </Button>
                  </div>
                </div>

                <div className="space-y-1">
                  <div className="flex justify-between gap-2">
                    <Label htmlFor={titleId} className="text-xs font-medium">
                      {t("communities.mod.settings.rule_title_label")}
                    </Label>
                    <span className="font-mono text-[11px] text-fg-subtle tabular-nums">
                      {characterCount(rule.title)}/{COMMUNITY_RULE_TITLE_MAX}
                    </span>
                  </div>
                  <Input
                    id={titleId}
                    value={rule.title}
                    disabled={saving}
                    aria-invalid={issues.some((issue) => issue.startsWith("title")) || undefined}
                    aria-describedby={issues.length > 0 ? errorId : undefined}
                    onChange={(event) => update(rule.key, { title: event.target.value })}
                  />
                </div>

                <div className="space-y-1">
                  <div className="flex justify-between gap-2">
                    <Label htmlFor={descriptionId} className="text-xs font-medium">
                      {t("communities.mod.settings.rule_description_label")}
                    </Label>
                    <span className="font-mono text-[11px] text-fg-subtle tabular-nums">
                      {characterCount(rule.description)}/{COMMUNITY_RULE_DESCRIPTION_MAX}
                    </span>
                  </div>
                  <Textarea
                    id={descriptionId}
                    value={rule.description}
                    disabled={saving}
                    rows={2}
                    aria-invalid={issues.includes("description_too_long") || undefined}
                    aria-describedby={issues.length > 0 ? errorId : undefined}
                    onChange={(event) => update(rule.key, { description: event.target.value })}
                  />
                </div>

                {issues.length > 0 ? (
                  <p id={errorId} role="alert" className="text-xs text-danger">
                    {issues
                      .map((issue) => t(`communities.mod.settings.rule_errors.${issue}`))
                      .join(" ")}
                  </p>
                ) : null}
              </li>
            );
          })}
        </ol>
      )}

      <div className="flex flex-wrap gap-2">
        <Button
          type="button"
          variant="secondary"
          size="sm"
          data-testid="add-rule-button"
          disabled={saving || drafts.length >= COMMUNITY_MAX_RULES}
          onClick={() =>
            setDrafts((current) => [...current, { key: nextKey(), title: "", description: "" }])
          }
        >
          <Plus aria-hidden="true" />
          <span>{t("communities.mod.settings.rule_add")}</span>
        </Button>
        <Button type="submit" size="sm" data-testid="save-rules-button" disabled={saving || !dirty}>
          {saving ? <Loader2 className="animate-spin" aria-hidden="true" /> : null}
          <span>{t("communities.mod.settings.rules_save")}</span>
        </Button>
      </div>
    </form>
  );
}
