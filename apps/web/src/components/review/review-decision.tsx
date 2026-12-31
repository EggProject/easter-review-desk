import type { TFunction } from "@easter-review-desk/translations/translations"
import { useTranslation } from "@easter-review-desk/i18n/react"
import { DecisionChoice, DecisionNotes } from "@/components/decisions/decision-text"
import { useLeaveGuard } from "@easter-review-desk/review-state/components/review/leave-guard"
import { useId, useState } from "react"
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import {
  Field,
  FieldContent,
  FieldDescription,
  FieldGroup,
  FieldLabel,
  FieldLegend,
  FieldSet,
} from "@/components/ui/field"
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group"
import { Textarea } from "@/components/ui/textarea"
import { useDesk } from "@easter-review-desk/review-state/lib/desk-context"
import { statusLabel, waitingLabel } from "@easter-review-desk/review-state/lib/review-logic"
import type { Outcome } from "@easter-review-desk/domain-schemas/review"
import type { Review } from "@easter-review-desk/review-state/lib/types"
import { useReviewDraft } from "./review-draft"
import { useRecordDecision } from "@easter-review-desk/review-state/components/review/use-record-decision"

export function outcomeLabel(outcome: Outcome, t: TFunction<"web">): string {
  switch (outcome) {
    case "accepted": return t("decision.accepted")
    case "accepted-with-changes": return t("decision.changed")
    case "rejected": return t("decision.rejected")
  }
}

// The server refuses the same cases, so a button is disabled exactly when the server would refuse it.
export function decisionProblem(
  review: Review,
  {
    outcome,
    optionId,
    note,
  }: { outcome: Outcome; optionId?: string; note: string }
): "kind" | "option" | "note" | undefined {
  if (review.kind === "batch") return "kind"
  if (
    optionId !== undefined &&
    !review.options.some((option) => option.id === optionId)
  )
    return "option"
  if (
    optionId === undefined &&
    review.options.length > 0 &&
    outcome === "accepted"
  )
    return "option"
  if (outcome !== "accepted" && !note.trim()) return "note"
  return undefined
}

function ReviewOptions({ options }: { options: Review["options"] }) {
  const { t } = useTranslation("web")
  const { optionId, setOptionId } = useReviewDraft()
  const legendId = useId()
  return (
    <FieldSet>
      <FieldLegend id={legendId}>{t("decision.options")}</FieldLegend>
      <RadioGroup
        aria-labelledby={legendId}
        value={optionId ?? null}
        onValueChange={setOptionId}
      >
        {options.map((option) => (
          <ReviewOption key={option.id} option={option} />
        ))}
      </RadioGroup>
    </FieldSet>
  )
}

function ReviewOption({ option }: { option: Review["options"][number] }) {
  const { t } = useTranslation("web")
  const id = useId()
  return (
    <Field orientation="horizontal">
      <RadioGroupItem
        id={id}
        value={option.id}
        aria-labelledby={`${id}-label`}
        aria-describedby={`${id}-description`}
      />
      <FieldContent>
        <FieldLabel id={`${id}-label`} htmlFor={id}>
          {option.label}
          {option.recommended && <Badge variant="secondary">{t("decision.recommended")}</Badge>}
        </FieldLabel>
        <FieldDescription id={`${id}-description`}>
          {option.description}
        </FieldDescription>
      </FieldContent>
    </Field>
  )
}

function DecisionHint({
  missingOption,
  missingNote,
}: {
  missingOption: boolean
  missingNote: boolean
}) {
  const { t } = useTranslation("web")
  if (!missingOption && !missingNote) return null
  return (
    <p>
      {missingOption && t("decision.optionHint")}
      {missingOption && missingNote && " "}
      {missingNote && t("decision.noteHint")}
    </p>
  )
}

function DecisionButtons({
  acceptedProblem,
  changesProblem,
  rejectedProblem,
  sending,
  decide,
}: {
  acceptedProblem: ReturnType<typeof decisionProblem>
  changesProblem: ReturnType<typeof decisionProblem>
  rejectedProblem: ReturnType<typeof decisionProblem>
  sending: boolean
  decide: (outcome: Outcome) => void
}) {
  const { t } = useTranslation("web")
  const { state } = useLeaveGuard()
  return (
    <div className="flex flex-wrap gap-2">
      <Button
        disabled={state !== "free" || sending || !!acceptedProblem}
        onClick={() => {
          decide("accepted")
        }}
      >
        {t("decision.accept")}
      </Button>
      <Button
        variant="outline"
        disabled={state !== "free" || sending || !!changesProblem}
        onClick={() => {
          decide("accepted-with-changes")
        }}
      >
        {t("decision.change")}
      </Button>
      <Button
        variant="destructive"
        disabled={state !== "free" || sending || !!rejectedProblem}
        onClick={() => {
          decide("rejected")
        }}
      >
        {t("decision.reject")}
      </Button>
    </div>
  )
}

function DecisionForm({ review }: { review: Review }) {
  const { t } = useTranslation("web")
  const [note, setNote] = useState("")
  const noteId = useId()
  const { optionId } = useReviewDraft()
  const { record, sending } = useRecordDecision(review.id, note)
  const option = review.options.find((item) => item.id === optionId)
  const acceptedProblem = decisionProblem(review, {
    outcome: "accepted",
    optionId,
    note,
  })
  const changesProblem = decisionProblem(review, {
    outcome: "accepted-with-changes",
    optionId,
    note,
  })
  const rejectedProblem = decisionProblem(review, { outcome: "rejected", note })
  const missingOption = acceptedProblem === "option"
  const missingNote = rejectedProblem === "note"

  function decide(outcome: Outcome) {
    const choice = outcome === "rejected" ? undefined : option
    record({
      outcome,
      note: note.trim(),
      ...(choice ? { optionId: choice.id } : {}),
    })
  }

  return (
    <FieldGroup>
      {review.options.length > 0 && <ReviewOptions options={review.options} />}
      <Field data-disabled={sending}>
        <FieldLabel htmlFor={noteId}>
          {t("decision.comment")}
        </FieldLabel>
        <Textarea
          id={noteId}
          value={note}
          disabled={sending}
          onChange={(event) => {
            setNote(event.target.value)
          }}
        />
      </Field>
      <DecisionButtons
        acceptedProblem={acceptedProblem}
        changesProblem={changesProblem}
        rejectedProblem={rejectedProblem}
        sending={sending}
        decide={decide}
      />
      <DecisionHint missingOption={missingOption} missingNote={missingNote} />
    </FieldGroup>
  )
}

export function ReviewDecision({ review }: { review: Review }) {
  const { t } = useTranslation("web")
  const { state } = useDesk()
  if (review.status === "waiting-user") return <DecisionForm review={review} />

  const decision = state.decisions.find(
    (entry) => entry.id === review.decisionId
  )
  return (
    <Alert>
      <AlertTitle>
        {decision
          ? outcomeLabel(decision.outcome, t)
          : (review.decisionId ?? statusLabel(review.status, t))}
      </AlertTitle>
      {decision && (
        <AlertDescription className="flex flex-col gap-1 [&_p:not(:last-child)]:mb-0">
          <div><DecisionChoice decision={decision} /></div>
          <DecisionNotes source={decision} />
          <div>{waitingLabel(decision.at, state.now, t)}</div>
        </AlertDescription>
      )}
    </Alert>
  )
}
