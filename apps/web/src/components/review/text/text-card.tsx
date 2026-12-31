import { useTranslation } from "@easter-review-desk/i18n/runtime"
import { Fragment, type Ref } from "react"
import type { Marker, Passage } from "@easter-review-desk/domain-schemas/mark"
import { Badge } from "@/components/ui/badge"
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card"
import type { DiffPart, TextSide, WordDiff } from "@easter-review-desk/review-state/lib/text-view"
import { passageSegments, type TextSegment } from "@easter-review-desk/review-state/lib/text-view-passage"
import { cn } from "cn"

function DiffText({ part }: { part: DiffPart }) {
  if (part.type === "removed")
    return (
      <del className="bg-diff-removed/30 decoration-diff-removed">
        {part.text}
      </del>
    )
  if (part.type === "added")
    return <ins className="bg-diff-added/30 no-underline">{part.text}</ins>
  return part.text
}

function SegmentText({ segment }: { segment: TextSegment }) {
  if (segment.type === "removed")
    return (
      <del
        data-start={segment.start}
        className="bg-diff-removed/30 decoration-diff-removed"
      >
        {segment.text}
      </del>
    )
  if (segment.type === "added")
    return (
      <ins data-start={segment.start} className="bg-diff-added/30 no-underline">
        {segment.text}
      </ins>
    )
  return <span data-start={segment.start}>{segment.text}</span>
}

function MarkedText({
  segments,
  marks,
  side,
  selectedId,
}: {
  segments: TextSegment[]
  marks: readonly Marker[]
  side: TextSide
  selectedId?: string
}) {
  return (
    <>
      {segments.map((segment) => {
        const starts = marks.filter(
          (mark) =>
            mark.passage?.side === side && mark.passage.start === segment.start
        )
        const content = <SegmentText segment={segment} />
        return (
          <Fragment key={segment.start}>
            {starts.map((mark) => (
              <Badge
                key={mark.id}
                aria-hidden="true"
                className="select-none"
                variant={mark.author === "agent" ? "default" : "secondary"}
              >
                {mark.n}
              </Badge>
            ))}
            {segment.markIds.length ? (
              <mark
                data-mark-ids={segment.markIds.join(" ")}
                className={cn(
                  "bg-accent text-foreground",
                  selectedId &&
                    segment.markIds.includes(selectedId) &&
                    "bg-primary/30 font-semibold"
                )}
              >
                {content}
              </mark>
            ) : (
              content
            )}
          </Fragment>
        )
      })}
    </>
  )
}

export function TextCard({
  title,
  parts,
  side,
  marks,
  draft,
  selectedId,
  textRef,
}: {
  title: string
  parts: WordDiff
  side?: TextSide
  marks: readonly Marker[]
  draft: Passage | null
  selectedId?: string
  textRef?: Ref<HTMLParagraphElement>
}) {
  const { t } = useTranslation("web")
  const ranges = marks.flatMap((mark) =>
    mark.passage && mark.passage.side === side
      ? [{ id: mark.id, ...mark.passage }]
      : []
  )
  let draftId = "draft"
  while (marks.some((mark) => mark.id === draftId)) draftId += "-"
  if (draft && draft.side === side) ranges.push({ id: draftId, ...draft })
  const segments = side ? passageSegments(parts, side, ranges) : []
  return (
    <Card data-side={side} className="min-w-0">
      <CardHeader>
        <CardTitle>{title}</CardTitle>
        <CardDescription className="sr-only">
          {t("editors.text.compare")}
        </CardDescription>
      </CardHeader>
      <CardContent>
        <p ref={textRef} data-text-side={side ?? "changes"}>
          {side ? (
            <MarkedText
              segments={segments}
              marks={marks}
              side={side}
              selectedId={selectedId}
            />
          ) : (
            parts.map((part, index) => (
              <Fragment key={index}>
                {index > 0 && " "}
                <DiffText part={part} />
              </Fragment>
            ))
          )}
        </p>
      </CardContent>
    </Card>
  )
}
