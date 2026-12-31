import { Fragment } from "react"
import { Trans, useTranslation } from "@easter-review-desk/i18n/runtime"
import type { Submission } from "@easter-review-desk/domain-schemas/submission"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from "@/components/ui/card"
import { useDesk } from "@easter-review-desk/review-state/lib/desk-context"
import { defaultMarkColor, markColorClasses } from "@easter-review-desk/review-state/lib/mark-colors"
import { waitingLabel } from "@easter-review-desk/review-state/lib/review-logic"
import { isAssigned } from "@easter-review-desk/review-state/lib/submission-view"
import { cn } from "cn"

export function SubmissionCard({
  submission,
  onAssign,
}: {
  submission: Submission
  onAssign: (opener: HTMLButtonElement) => void
}) {
  const { t } = useTranslation("web")
  const { state } = useDesk()
  const { pageTitle, pageUrl, sentAt, marks, sessionId, issueKey } = submission
  return (
    <Card className={cn("min-w-0 grow shadow-sm", marks.length > 1 ? "basis-2xl" : "basis-sm")}>
      <CardHeader>
        <CardTitle className="wrap-anywhere">{pageTitle}</CardTitle>
        <CardDescription className="break-all">{pageUrl}</CardDescription>
        <CardDescription><Trans ns="web" i18nKey="navigation.submission.sent" values={{ time: waitingLabel(sentAt, state.now, t) }} components={{ part: <Fragment /> }} /></CardDescription>
      </CardHeader>
      <CardContent className="flex grow flex-wrap content-start gap-4">
        {marks.map(({ picture, note }, index) => (
          <figure key={index} className="flex min-w-0 max-w-sm grow basis-64 flex-col gap-2">
            <div className="relative min-w-0 overflow-hidden rounded-md ring-1 ring-border">
              <img
                src={picture.src}
                width={picture.width}
                height={picture.height}
                className="block h-auto w-full"
                alt={t("navigation.submission.image", { pageTitle, number: index + 1 })}
              />
              <div
                aria-hidden="true"
                className={cn("pointer-events-none absolute border-2", markColorClasses[defaultMarkColor].border)}
                style={{
                  left: `${String(picture.x * 100)}%`,
                  top: `${String(picture.y * 100)}%`,
                  width: `${String(picture.w * 100)}%`,
                  height: `${String(picture.h * 100)}%`,
                }}
              />
            </div>
            <figcaption className="wrap-anywhere">{note}</figcaption>
          </figure>
        ))}
      </CardContent>
      <CardFooter className="flex flex-wrap gap-2">
        {isAssigned(submission) ? (
          <>
            {sessionId !== undefined && <Badge variant="secondary">{sessionId}</Badge>}
            {issueKey !== undefined && <Badge variant="secondary">{issueKey}</Badge>}
          </>
        ) : (
          <Button aria-haspopup="dialog" aria-label={t("navigation.submission.assignPage", { pageTitle })} onClick={(event) => { onAssign(event.currentTarget) }}>
            {t("navigation.submission.assign")}
          </Button>
        )}
      </CardFooter>
    </Card>
  )
}
