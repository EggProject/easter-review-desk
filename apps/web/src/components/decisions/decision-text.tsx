import type { Decision } from "@easter-review-desk/domain-schemas/decision"
import type { Round } from "@easter-review-desk/domain-schemas/review"
import { useTranslation } from "@easter-review-desk/i18n/runtime"
import { decisionLabel, decisionNoteParts } from "@easter-review-desk/review-state/lib/decision-labels"

export function DecisionLabel({ decision }: { decision: Decision }) {
  const { t } = useTranslation("web")
  return decisionLabel(decision, t)
}

export function DecisionChoice({ decision }: { decision: Decision }) {
  const { t } = useTranslation("web")
  return decisionLabel(decision, t) || t("decision.noOption")
}

export function decisionReceipt(decision: Decision) {
  return <>{decision.id} · <DecisionChoice decision={decision} /></>
}

type Notes = Pick<Round, "note" | "batch">

function firstLine(text: string) {
  return text.split(/\r?\n/u, 1)[0] ?? ""
}

export function FirstDecisionNote({ decision }: { decision: Decision }) {
  const { t } = useTranslation("web")
  if (!decision.batch) return firstLine(decision.note)
  const [first] = decision.batch.notes
  if (!first) return null
  if (first.page.includes("\n")) return firstLine(first.page)
  return decisionNoteParts({ ...first, text: firstLine(first.text) }, t)
}

export function DecisionNotes({ source: { batch, note } }: { source: Notes }) {
  const { t } = useTranslation("web")
  if (!batch) return note && <p className="break-words whitespace-pre-wrap">{note}</p>
  return batch.notes.map((line, index) => (
    <p key={index} className="break-words whitespace-pre-wrap">{decisionNoteParts(line, t)}</p>
  ))
}
