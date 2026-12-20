import { config } from "@/config"
import { reviewsRoutes } from "@easter-review-desk-mcp/contract/http/reviews/group"
import {
  useEffect,
  useId,
  useRef,
  useState,
  type ReactNode,
  type SubmitEvent,
} from "react"
import { Bot, Info } from "lucide-react"
import { cn } from "cn"
import { Schema } from "effect"
import { Comment } from "@easter-review-desk-mcp/contract/domain/review"
import type { CommentRequest } from "@easter-review-desk-mcp/contract/http/reviews/requests"
import { useReportDraft } from "@/components/review/leave-guard"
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
import { toast } from "@/components/ui/toast"
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip"
import { useDesk } from "@/lib/desk-context"
import { waitingLabel } from "@/lib/review-logic"
import type { Review } from "@/lib/types"
import { refusalError } from "./refusal-error"
import { outcomeLabel } from "./review-decision"

const decodeComment = Schema.decodeUnknownSync(Comment)

async function postComment(reviewId: string, text: string): Promise<Comment> {
  const request: CommentRequest = { author: "user", text }
  const response = await fetch(
    reviewsRoutes.comment.replace(":reviewId", encodeURIComponent(reviewId)),
    {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(request),
    }
  )
  if (!response.ok) throw await refusalError("comment", response)
  const body: unknown = await response.json()
  return decodeComment(body)
}

function AuthorAvatar({ author }: { author: Comment["author"] }) {
  return (
    <>
      <Avatar>
        <AvatarFallback
          aria-hidden="true"
          className={cn(
            author === "agent" && "bg-primary text-primary-foreground"
          )}
        >
          {author === "agent" ? <Bot className="size-5" /> : "TE"}
        </AvatarFallback>
      </Avatar>
      <span className="sr-only">{author === "agent" ? "Agent" : "Te"}</span>
    </>
  )
}

export function ReviewComments({ review }: { review: Review }) {
  const { state, addComment } = useDesk()
  const [text, setText] = useState("")
  const [sending, setSending] = useState(false)
  const focusAfterSend = useRef(false)
  useReportDraft(text.trim() ? "note" : null)
  const fieldId = useId()
  const field = useRef<HTMLTextAreaElement>(null)
  const comments = [...review.comments].sort(
    (a, b) => Date.parse(a.at) - Date.parse(b.at)
  )

  useEffect(() => {
    if (sending || !focusAfterSend.current) return
    focusAfterSend.current = false
    field.current?.focus()
  }, [sending])

  function send(event: SubmitEvent<HTMLFormElement>) {
    event.preventDefault()
    const comment = text.trim()
    if (!comment || sending) return
    setSending(true)
    void postComment(review.id, comment)
      .then((saved) => {
        addComment(review.id, saved)
        setText("")
      })
      .catch((error: unknown) => {
        console.error("Could not send the comment", error)
        toast.add({
          title: "A megjegyzés nem mentődött",
          description: error instanceof Error ? error.message : String(error),
          type: "error",
        })
      })
      .finally(() => {
        focusAfterSend.current = true
        setSending(false)
      })
  }

  return (
    <div className="flex flex-col gap-3">
      <ItemGroup>
        {comments.map((comment) => (
          <Item role="listitem" key={comment.id} size="sm" variant="outline">
            <ItemMedia>
              <AuthorAvatar author={comment.author} />
            </ItemMedia>
            <ItemContent className="min-w-0">
              <ItemTitle>{waitingLabel(comment.at, state.now)}</ItemTitle>
              <p className="break-words whitespace-pre-wrap">{comment.text}</p>
            </ItemContent>
          </Item>
        ))}
      </ItemGroup>
      <form
        onSubmit={send}
        className="flex flex-col items-start gap-2"
      >
        <FieldGroup>
          <Field data-disabled={sending}>
            <div className="flex items-center gap-1">
              <FieldLabel htmlFor={fieldId}>
                Új megjegyzés az egész tételhez
              </FieldLabel>
              <Tooltip>
                <TooltipTrigger
                  render={
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon-xs"
                      aria-label="Mihez tartozik ez a megjegyzés?"
                    />
                  }
                >
                  <Info data-icon="inline-start" />
                </TooltipTrigger>
                <TooltipContent {...config.popup}>
                  Az egész tételhez tartozik, nem egy képhez vagy jelöléshez.
                  Egy részlethez rajzolj jelölést.
                </TooltipContent>
              </Tooltip>
            </div>
            <Textarea
              ref={field}
              id={fieldId}
              value={text}
              disabled={sending}
              onChange={(event) => {
                setText(event.target.value)
              }}
            />
          </Field>
        </FieldGroup>
        <Button type="submit" disabled={sending || !text.trim()}>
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
          <ItemContent className="min-w-0 gap-3">
            <ItemTitle>{round.n}. kör</ItemTitle>
            <div className="flex items-start gap-2">
              <AuthorAvatar author="agent" />
              <div className="flex min-w-0 flex-col gap-1">
                <p className="text-muted-foreground">
                  Az agent küldte · {waitingLabel(round.at, state.now)}
                </p>
                <p className="break-words whitespace-pre-wrap">
                  {round.summary}
                </p>
              </div>
            </div>
            {round.outcome && (
              <div className="flex items-start gap-2">
                <AuthorAvatar author="user" />
                <div className="flex min-w-0 flex-col items-start gap-1">
                  <p className="text-muted-foreground">Te döntöttél</p>
                  <Badge variant="secondary">
                    {outcomeLabel(round.outcome)}
                  </Badge>
                  {round.note && (
                    <p className="break-words whitespace-pre-wrap">
                      {round.note}
                    </p>
                  )}
                </div>
              </div>
            )}
          </ItemContent>
        </Item>
      ))}
    </ItemGroup>
  )
}

function Fact({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="grid grid-cols-[6rem_minmax(0,1fr)] gap-x-4">
      <dt className="text-muted-foreground">{label}</dt>
      <dd className="wrap-anywhere">{children}</dd>
    </div>
  )
}

export function ReviewFacts({ review }: { review: Review }) {
  const { state } = useDesk()
  const issue = state.issues.find((item) => item.key === review.issueKey)
  return (
    <dl className="flex flex-col gap-3">
      <Fact label="Issue">
        {review.issueKey}
        {issue?.title && ` · ${issue.title}`}
      </Fact>
      <Fact label="Session">{review.sessionId}</Fact>
      <Fact label="Oldal">{review.page}</Fact>
      {review.tags.length > 0 && (
        <Fact label="Címkék">
          <span className="flex flex-wrap gap-1">
            {review.tags.map((tag) => (
              <Badge key={tag} variant="outline">
                {tag}
              </Badge>
            ))}
          </span>
        </Fact>
      )}
      <Fact label="Érkezett">{waitingLabel(review.createdAt, state.now)}</Fact>
    </dl>
  )
}
