import { cn } from "cn"
import type { RefObject } from "react"
import { Badge } from "@/components/ui/badge"
import {
  Card,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from "@/components/ui/card"
import { AssignDialog } from "@/components/submissions/assign-dialog"
import { useDesk } from "@/lib/desk-context"
import { waitingLabel } from "@/lib/review-logic"
import { assignmentParts } from "@/lib/submission-view"
import { defaultMarkColor, markColorClasses } from "@/lib/mark-colors"
import type { MarkPicture, Submission } from "@/lib/types"

function SubmissionPicture({
  picture,
  alt,
}: {
  picture: MarkPicture
  alt: string
}) {
  return (
    <div className="relative min-w-0 overflow-hidden">
      <img
        src={picture.src}
        width={picture.width}
        height={picture.height}
        className="block h-auto w-full"
        alt={alt}
      />
      <div
        aria-hidden="true"
        className={cn(
          "pointer-events-none absolute border-2",
          markColorClasses[defaultMarkColor].border
        )}
        style={{
          left: `${picture.x * 100}%`,
          top: `${picture.y * 100}%`,
          width: `${picture.w * 100}%`,
          height: `${picture.h * 100}%`,
        }}
      />
    </div>
  )
}

export function SubmissionCard({
  submission,
  assignedHeading,
}: {
  submission: Submission
  assignedHeading: RefObject<HTMLHeadingElement | null>
}) {
  const { state } = useDesk()
  const assigned =
    submission.sessionId !== undefined || submission.issueKey !== undefined
  const parts = assignmentParts(state, submission)
  return (
    <Card>
      <CardHeader>
        <CardTitle>{submission.pageTitle}</CardTitle>
        <CardDescription className="break-all">
          {submission.pageUrl}
        </CardDescription>
        <CardDescription>
          Beküldve: {waitingLabel(submission.sentAt, state.now)}
        </CardDescription>
      </CardHeader>
      <CardContent className="flex flex-wrap gap-4">
        {submission.marks.map((mark, index) => (
          <figure key={index} className="flex w-full max-w-sm flex-col gap-2">
            <SubmissionPicture
              picture={mark.picture}
              alt={`${submission.pageTitle}, ${index + 1}. jelölés képe`}
            />
            <figcaption>{mark.note}</figcaption>
          </figure>
        ))}
      </CardContent>
      <CardFooter className="flex flex-wrap gap-2">
        {assigned ? (
          parts.map((part) => (
            <Badge key={part} variant="secondary">
              {part}
            </Badge>
          ))
        ) : (
          <AssignDialog
            id={submission.id}
            pageTitle={submission.pageTitle}
            assignedHeading={assignedHeading}
          />
        )}
      </CardFooter>
    </Card>
  )
}
