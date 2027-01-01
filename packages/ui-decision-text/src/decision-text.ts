import type { Decision } from "@easter-review-desk/domain-schemas/decision"
import type { Round } from "@easter-review-desk/domain-schemas/review"
import { decisionLabel, decisionNoteParts } from "@easter-review-desk/review-state/lib/decision-labels"
import type { TFunction } from "@easter-review-desk/translations/translations"
import type { Html } from "effect/ui/html"

export { decisionLabel as DecisionLabel }

type Notes = Pick<Round, "note" | "batch">
type Translate = TFunction<"web">

export function DecisionChoice(decision: Decision, translate: Translate) {
  return decisionLabel(decision, translate) || translate("decision.noOption")
}

export function decisionReceipt(decision: Decision, translate: Translate) {
  return decision.id + " · " + DecisionChoice(decision, translate)
}

function firstLine(text: string) {
  return text.split(/\r?\n/u, 1)[0] ?? ""
}

export function FirstDecisionNote({ batch, note }: Pick<Decision, "note" | "batch">, translate: Translate) {
  if (!batch) return firstLine(note)
  const [first] = batch.notes
  if (!first) return null
  if (first.page.includes("\n")) return firstLine(first.page)
  return decisionNoteParts({ ...first, text: firstLine(first.text) }, translate).join("")
}

export function decisionNoteLines({ batch, note }: Notes, translate: Translate) {
  if (batch) return batch.notes.map(line => decisionNoteParts(line, translate).join(""))
  return note ? [note] : []
}

export function DecisionNotes<Message>(h: Html.Tags<Message>, lines: readonly string[]) {
  return lines.map((line, index) => h.p.key(String(index)).class("review-desk-decision-note").children(line))
}
