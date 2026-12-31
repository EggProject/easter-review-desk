import { Schema } from "effect"
import { isNoOptionRejection, type Decision } from "./decision.ts"
import { Language } from "./language.ts"

function template(...keys: string[]) {
  return Schema.String.check(Schema.makeFilter(value => {
    if (!value.trim()) return false
    const remainder = keys.reduce((text, key) => text.replace("{{" + key + "}}", ""), value)
    return keys.every(key => value.includes("{{" + key + "}}")) && !/[{}]/u.test(remainder)
  }))
}

const summary = template("ok", "count")

export const DecisionLabels = Schema.Struct({
  language: Language,
  noOption: template(),
  batch: Schema.Struct({ one: Schema.optionalKey(summary), other: summary }),
  mark: template("n"),
})
export type DecisionLabels = typeof DecisionLabels.Type
export const EncodedDecisionLabels = Schema.fromJsonString(DecisionLabels)
export const encodeDecisionLabels = Schema.encodeSync(EncodedDecisionLabels)

export function fillDecisionLabels(decision: Decision, labels: DecisionLabels) {
  const { batch, note, optionLabel } = decision
  if (isNoOptionRejection(decision)) return { optionLabel: labels.noOption, note }
  if (!batch) return { optionLabel, note }
  const category = new Intl.PluralRules(labels.language).select(batch.change)
  const pattern = category === "one" ? labels.batch.one ?? labels.batch.other : labels.batch.other
  return {
    optionLabel: pattern.replace("{{ok}}", String(batch.ok)).replace("{{count}}", String(batch.change)),
    note: batch.notes.map(({ page, width, mark, text }) => {
      const suffix = mark === undefined ? "" : ", " + labels.mark.replace("{{n}}", String(mark))
      return page + ", " + String(width) + suffix + ": " + text
    }).join("\n"),
  }
}
