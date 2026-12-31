import type { BatchSummary } from "@easter-review-desk/domain-schemas/batch-summary"
import { isNoOptionRejection, type Decision } from "@easter-review-desk/domain-schemas/decision"
import { DecisionLabels } from "@easter-review-desk/domain-schemas/decision-labels"
import type { i18n, TFunction } from "@easter-review-desk/translations/translations"
import { Schema } from "effect"

export function decisionLabel(decision: Decision, t: TFunction<"web">) {
  if (isNoOptionRejection(decision)) return t("decision.noOption")
  if (!decision.batch) return decision.optionLabel
  const { ok, change } = decision.batch
  return t("decision.batch.summary", { count: change, ok })
}

// React renders the parts as separate text nodes. The palette searches the same line.
export function decisionNoteParts({ page, width, mark, text }: BatchSummary["notes"][number], t: TFunction<"web">) {
  return mark === undefined
    ? [page, ", ", width, ": ", text]
    : [page, ", ", width, ", ", t("decision.batch.mark", { n: mark }), ": ", text]
}

const decodeLabels = Schema.decodeUnknownSync(DecisionLabels)

export function decisionLabels(translations: i18n, language: string) {
  const resource = (key: string): unknown => translations.getResource(language, "web", key)
  const { pluralCategories } = new Intl.PluralRules(language).resolvedOptions()
  return decodeLabels({
    language,
    noOption: resource("decision.noOption"),
    batch: Object.fromEntries(pluralCategories.map(category => [
      category, resource(`decision.batch.summary_${category}`),
    ])),
    mark: resource("decision.batch.mark"),
  })
}
