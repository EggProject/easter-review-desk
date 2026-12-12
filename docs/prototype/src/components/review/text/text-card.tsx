import { Fragment, type Ref } from "react"
import { Badge } from "@/components/ui/badge"
import {
  Card,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from "@/components/ui/card"
import { passageSegments } from "@/lib/mark-view"
import type { wordDiff } from "@/lib/review-logic"
import type { Marker, Passage } from "@/lib/types"
import { cn } from "cn"

type Parts = ReturnType<typeof wordDiff>

function DiffPart({ part }: { part: Parts[number] }) {
  if (part.type === "removed")
    return <del className="bg-destructive/10">{part.text}</del>
  if (part.type === "added")
    return <ins className="bg-primary/10">{part.text}</ins>
  return part.text
}

type Segment = ReturnType<typeof passageSegments>[number]

function segmentTag(type: Segment["type"]) {
  if (type === "removed") return "del"
  if (type === "added") return "ins"
  return "span"
}

function SegmentText({ segment }: { segment: Segment }) {
  const Tag = segmentTag(segment.type)
  return (
    <Tag
      data-start={segment.start}
      className={cn(
        segment.type === "removed" && "bg-destructive/10",
        segment.type === "added" && "bg-primary/10"
      )}
    >
      {segment.text}
    </Tag>
  )
}

function MarkedText({
  segments,
  marks,
  side,
  selectedId,
}: {
  segments: ReturnType<typeof passageSegments>
  marks: Marker[]
  side: Passage["side"]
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
  parts: Parts
  side?: Passage["side"]
  marks: Marker[]
  draft: Passage | null
  selectedId?: string
  textRef?: Ref<HTMLParagraphElement>
}) {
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
    <Card className="min-w-0">
      <CardHeader>
        <CardTitle>{title}</CardTitle>
        <CardDescription className="sr-only">
          Szöveges összehasonlítás
        </CardDescription>
      </CardHeader>
      <CardContent>
        <p ref={textRef}>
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
                <DiffPart part={part} />
              </Fragment>
            ))
          )}
        </p>
      </CardContent>
      <CardFooter className="sr-only">A szöveg vége</CardFooter>
    </Card>
  )
}
