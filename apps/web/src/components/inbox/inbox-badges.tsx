import { useTranslation } from "@easter-review-desk/i18n/runtime"
import { Badge } from "@/components/ui/badge"
import { useInboxFilter } from "@easter-review-desk/review-state/components/inbox-filter-context"
import { useDesk } from "@easter-review-desk/review-state/lib/desk-context"
import { kindLabel, statusLabel, waitingLabel } from "@easter-review-desk/review-state/lib/review-logic"
import { reviewWarnings } from "@easter-review-desk/review-state/lib/review-view"
import type { Review } from "@easter-review-desk/review-state/lib/types"

export function InboxBadges({
  review,
  interactive = false,
}: {
  review: Review
  interactive?: boolean
}) {
  const { t } = useTranslation("web")
  const { state } = useDesk()
  const { setFilter } = useInboxFilter()
  const { mismatch } = reviewWarnings(review)
  const round = review.rounds.at(-1)

  return (
    <div className="flex flex-wrap gap-1">
      <Badge variant="secondary">{kindLabel(review.kind, t)}</Badge>
      <Badge
        variant="outline"
        render={
          interactive ? (
            <button
              type="button"
              aria-label={t("navigation.list.filterIssue", { issueKey: review.issueKey })}
              onClick={() => {
                setFilter({ issueKey: review.issueKey })
              }}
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
              aria-label={t("navigation.list.filterSession", { sessionId: review.sessionId })}
              onClick={() => {
                setFilter({ sessionId: review.sessionId })
              }}
            />
          ) : undefined
        }
      >
        {review.sessionId}
      </Badge>
      <Badge variant="outline">
        {waitingLabel(review.createdAt, state.now, t)}
      </Badge>
      {review.rounds.length > 1 && round && (
        <Badge variant="outline">{t("navigation.list.round", { number: round.n })}</Badge>
      )}
      {review.status !== "waiting-user" && (
        <Badge variant="secondary">{statusLabel(review.status, t)}</Badge>
      )}
      {mismatch && <Badge variant="destructive">{t("navigation.list.mismatch")}</Badge>}
    </div>
  )
}
