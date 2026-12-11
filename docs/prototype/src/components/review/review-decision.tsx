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
import { outcomeLabel, statusLabel, waitingLabel } from "@/lib/review-logic"
import type { Outcome, Review } from "@/lib/types"
import { useReviewDraft } from "./review-draft"
import { useRecordDecision } from "./use-record-decision"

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
  const messages = []
  if (missingOption) messages.push("Az elfogadáshoz válassz egy lehetőséget.")
  if (missingNote)
    messages.push("A változtatáshoz vagy az elutasításhoz írj megjegyzést.")
  return messages.length > 0 && <p>{messages.join(" ")}</p>
}

function DecisionForm({ review }: { review: Review }) {
  const [note, setNote] = useState("")
  const noteId = useId()
  const { optionId } = useReviewDraft()
  const record = useRecordDecision()
  const option = review.options.find((item) => item.id === optionId)
  const missingOption = review.options.length > 0 && !option
  const missingNote = !note.trim()

  function decide(outcome: Outcome) {
    const choice = outcome === "rejected" ? undefined : option
    record(
      {
        type: "decide",
        reviewId: review.id,
        outcome,
        note,
        ...(choice ? { optionId: choice.id } : {}),
      },
      choice?.label ?? "Egyik sem"
    )
  }

  return (
    <FieldGroup>
      {review.options.length > 0 && <ReviewOptions options={review.options} />}
      <Field>
        <FieldLabel htmlFor={noteId}>
          Megjegyzés vagy kért változtatás
        </FieldLabel>
        <Textarea
          id={noteId}
          value={note}
          onChange={(event) => setNote(event.target.value)}
        />
      </Field>
      <div className="flex flex-wrap gap-2">
        <Button disabled={missingOption} onClick={() => decide("accepted")}>
          Elfogadom
        </Button>
        <Button
          variant="outline"
          disabled={missingOption || missingNote}
          onClick={() => decide("accepted-with-changes")}
        >
          Elfogadom változtatással
        </Button>
        <Button
          variant="destructive"
          disabled={missingNote}
          onClick={() => decide("rejected")}
        >
          Egyik sem jó
        </Button>
      </div>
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
          <div>{decision.optionLabel}</div>
          {decision.note && (
            <div className="whitespace-pre-wrap">{decision.note}</div>
          )}
          <div>{waitingLabel(decision.at, state.now)}</div>
        </AlertDescription>
      )}
    </Alert>
  )
}
