import { useId, useRef, useState, type FormEvent } from "react"
import { Avatar, AvatarFallback } from "@/components/ui/avatar"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Field, FieldGroup, FieldLabel } from "@/components/ui/field"
import {
  Item,
  ItemContent,
  ItemGroup,
  ItemMedia,
  ItemTitle,
} from "@/components/ui/item"
import { Textarea } from "@/components/ui/textarea"
import { useDesk } from "@/lib/desk-context"
import { outcomeLabel, waitingLabel } from "@/lib/review-logic"
import type { Review } from "@/lib/types"

export function ReviewComments({ review }: { review: Review }) {
  const { state, dispatch } = useDesk()
  const [text, setText] = useState("")
  const fieldId = useId()
  const field = useRef<HTMLTextAreaElement>(null)
  const comments = [...review.comments].sort(
    (a, b) => Date.parse(a.at) - Date.parse(b.at)
  )

  function send(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!text.trim()) return
    dispatch({ type: "add-comment", reviewId: review.id, text })
    setText("")
    field.current?.focus()
  }

  return (
    <div className="flex flex-col gap-3">
      <ItemGroup>
        {comments.map((comment) => (
          <Item role="listitem" key={comment.id} size="sm" variant="outline">
            <ItemMedia>
              <Avatar>
                <AvatarFallback aria-hidden="true">
                  {comment.author === "agent" ? "AG" : "TE"}
                </AvatarFallback>
              </Avatar>
              <span className="sr-only">
                {comment.author === "agent" ? "Agent" : "Te"}
              </span>
            </ItemMedia>
            <ItemContent className="min-w-0">
              <ItemTitle>{waitingLabel(comment.at, state.now)}</ItemTitle>
              <p className="break-words whitespace-pre-wrap">{comment.text}</p>
            </ItemContent>
          </Item>
        ))}
      </ItemGroup>
      <form onSubmit={send} className="flex flex-col items-start gap-2">
        <FieldGroup>
          <Field>
            <FieldLabel htmlFor={fieldId}>Új megjegyzés</FieldLabel>
            <Textarea
              ref={field}
              id={fieldId}
              value={text}
              onChange={(event) => setText(event.target.value)}
            />
          </Field>
        </FieldGroup>
        <Button type="submit" disabled={!text.trim()}>
          Küldés
        </Button>
      </form>
    </div>
  )
}

export function ReviewRounds({ review }: { review: Review }) {
  const { state } = useDesk()
  return (
    <ItemGroup>
      {[...review.rounds].reverse().map((round) => (
        <Item role="listitem" key={round.n} size="sm" variant="outline">
          <ItemContent className="min-w-0">
            <ItemTitle>
              {round.n}. kör{" "}
              {round.outcome && (
                <Badge variant="secondary">{outcomeLabel(round.outcome)}</Badge>
              )}
            </ItemTitle>
            <p>{waitingLabel(round.at, state.now)}</p>
            <p>{round.summary}</p>
            {round.outcome && round.note && (
              <p className="break-words whitespace-pre-wrap">{round.note}</p>
            )}
          </ItemContent>
        </Item>
      ))}
    </ItemGroup>
  )
}

export function ReviewFacts({ review }: { review: Review }) {
  const { state } = useDesk()
  const issue = state.issues.find((item) => item.key === review.issueKey)
  const session = state.sessions.find((item) => item.id === review.sessionId)
  return (
    <dl className="flex flex-col gap-2">
      <div>
        <dt>Issue</dt>
        <dd>
          {review.issueKey}
          {issue && ` · ${issue.title}`}
        </dd>
      </div>
      <div>
        <dt>Session</dt>
        <dd>{session?.name ?? review.sessionId}</dd>
      </div>
      <div>
        <dt>Oldal</dt>
        <dd>{review.page}</dd>
      </div>
      {review.tags.length > 0 && (
        <div>
          <dt>Címkék</dt>
          <dd className="flex flex-wrap gap-1">
            {review.tags.map((tag) => (
              <Badge key={tag} variant="outline">
                {tag}
              </Badge>
            ))}
          </dd>
        </div>
      )}
      <div>
        <dt>Érkezett</dt>
        <dd>{waitingLabel(review.createdAt, state.now)}</dd>
      </div>
    </dl>
  )
}
