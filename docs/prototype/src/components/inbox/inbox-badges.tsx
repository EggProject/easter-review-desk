import { Badge } from "@/components/ui/badge"
import { useInboxFilter } from "@/components/inbox-filter-context"
import { useDesk } from "@/lib/desk-context"
import { kindLabel, statusLabel, waitingLabel } from "@/lib/review-logic"
import { reviewWarnings } from "@/lib/review-view"
import type { Review } from "@/lib/types"

export function InboxBadges({
  review,
  interactive = false,
}: {
  review: Review
  interactive?: boolean
}) {
  const { state } = useDesk()
  const { setFilter } = useInboxFilter()
  const sessionName =
    state.sessions.find((session) => session.id === review.sessionId)?.name ??
    review.sessionId
  const { stale, mismatch } = reviewWarnings(review)
  const round = review.rounds.at(-1)

  return (
    <div className="flex flex-wrap gap-1">
      <Badge variant="secondary">{kindLabel(review.kind)}</Badge>
      <Badge
        variant="outline"
        render={
          interactive ? (
            <button
              type="button"
              aria-label={`Szűrés erre az issue-ra: ${review.issueKey}`}
              onClick={() => setFilter({ issueKey: review.issueKey })}
            />
          ) : undefined
        }
      >
        {review.issueKey}
      </Badge>
      <Badge
        variant="outline"
        render={
          interactive ? (
            <button
              type="button"
              aria-label={`Szűrés erre a sessionre: ${sessionName}`}
              onClick={() => setFilter({ sessionId: review.sessionId })}
            />
          ) : undefined
        }
      >
        {sessionName}
      </Badge>
      <Badge variant="outline">
        {waitingLabel(review.createdAt, state.now)}
      </Badge>
      {review.rounds.length > 1 && round && (
        <Badge variant="outline">{round.n}. kör</Badge>
      )}
      {review.status !== "waiting-user" && (
        <Badge variant="secondary">{statusLabel(review.status)}</Badge>
      )}
      {stale && <Badge variant="destructive">Elavult kép</Badge>}
      {mismatch && <Badge variant="destructive">Szélesség eltér</Badge>}
    </div>
  )
}
