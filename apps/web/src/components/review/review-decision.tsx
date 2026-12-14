import { useLeaveGuard } from "@/components/review/leave-guard"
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
import { useDesk } from "@/lib/desk-context"
import { statusLabel, waitingLabel } from "@/lib/review-logic"
import type { Outcome } from "@easter-review-desk-mcp/contract/domain/review"
import type { Review } from "@/lib/types"
import { useReviewDraft } from "./review-draft"
import { useRecordDecision } from "./use-record-decision"

const outcomes: Record<Outcome, string> = {
  accepted: "Elfogadva",
  "accepted-with-changes": "Elfogadva változtatással",
  rejected: "Elutasítva",
}

// The server stores no option label for a rejection or an item without options.
const noOptionLabel = "Egyik sem"

export function outcomeLabel(outcome: Outcome): string {
  return outcomes[outcome]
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
    outcome !== "rejected"
  )
    return "option"
  if (outcome !== "accepted" && !note.trim()) return "note"
  return undefined
}

function ReviewOptions({ options }: { options: Review["options"] }) {
  const { optionId, setOptionId } = useReviewDraft()
  const legendId = useId()
  return (
    <FieldSet>
      <FieldLegend id={legendId}>Lehetőségek</FieldLegend>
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
          {option.recommended && <Badge variant="secondary">Javasolt</Badge>}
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
  const messages: string[] = []
  if (missingOption) messages.push("Az elfogadáshoz válassz egy lehetőséget.")
  if (missingNote)
    messages.push("A változtatáshoz vagy az elutasításhoz írj megjegyzést.")
  return messages.length > 0 && <p>{messages.join(" ")}</p>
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
  const { state } = useLeaveGuard()
  return (
    <div className="flex flex-wrap gap-2">
      <Button
        disabled={state !== "free" || sending || !!acceptedProblem}
        onClick={() => {
          decide("accepted")
        }}
      >
        Elfogadom
      </Button>
      <Button
        variant="outline"
        disabled={state !== "free" || sending || !!changesProblem}
        onClick={() => {
          decide("accepted-with-changes")
        }}
      >
        Elfogadom változtatással
      </Button>
      <Button
        variant="destructive"
        disabled={state !== "free" || sending || !!rejectedProblem}
        onClick={() => {
          decide("rejected")
        }}
      >
        Egyik sem jó
      </Button>
    </div>
  )
}

function DecisionForm({ review }: { review: Review }) {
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
    record(
      {
        outcome,
        note: note.trim(),
        ...(choice ? { optionId: choice.id } : {}),
      },
      choice?.label ?? noOptionLabel
    )
  }

  return (
    <FieldGroup>
      {review.options.length > 0 && <ReviewOptions options={review.options} />}
      <Field data-disabled={sending}>
        <FieldLabel htmlFor={noteId}>
          Megjegyzés vagy kért változtatás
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
  const { state } = useDesk()
  if (review.status === "waiting-user") return <DecisionForm review={review} />

  const decision = state.decisions.find(
    (entry) => entry.id === review.decisionId
  )
  return (
    <Alert>
      <AlertTitle>
        {decision
          ? outcomeLabel(decision.outcome)
          : (review.decisionId ?? statusLabel(review.status))}
      </AlertTitle>
      {decision && (
        <AlertDescription className="flex flex-col gap-1">
          <div>{decision.optionLabel || noOptionLabel}</div>
          {decision.note && (
            <div className="whitespace-pre-wrap">{decision.note}</div>
          )}
          <div>{waitingLabel(decision.at, state.now)}</div>
        </AlertDescription>
      )}
    </Alert>
  )
}
