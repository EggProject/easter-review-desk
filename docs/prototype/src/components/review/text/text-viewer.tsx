import { Fragment, useState } from "react"
import {
  Card,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from "@/components/ui/card"
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group"
import { useMinWidth } from "@/hooks/use-min-width"
import { wordDiff } from "@/lib/review-logic"
import { diffStats, sideParts } from "@/lib/text-view"
import type { TextReview } from "@/lib/types"

type Parts = ReturnType<typeof wordDiff>

function DiffPart({ part }: { part: Parts[number] }) {
  if (part.type === "removed")
    return <del className="bg-destructive/10">{part.text}</del>
  if (part.type === "added")
    return <ins className="bg-primary/10">{part.text}</ins>
  return part.text
}

function TextCard({ title, parts }: { title: string; parts: Parts }) {
  return (
    <Card className="min-w-0">
      <CardHeader>
        <CardTitle>{title}</CardTitle>
        <CardDescription className="sr-only">
          Szöveges összehasonlítás
        </CardDescription>
      </CardHeader>
      <CardContent>
        <p>
          {parts.map((part, index) => (
            <Fragment key={index}>
              {index > 0 && " "}
              <DiffPart part={part} />
            </Fragment>
          ))}
        </p>
      </CardContent>
      <CardFooter className="sr-only">A szöveg vége</CardFooter>
    </Card>
  )
}

export function TextViewer({ review }: { review: TextReview }) {
  const wide = useMinWidth(900)
  const [layout, setLayout] = useState<"side" | "combined">(() =>
    wide ? "side" : "combined"
  )
  const parts = wordDiff(review.before.text, review.after.text)
  const stats = diffStats(parts)
  return (
    <div className="flex min-w-0 flex-col gap-4 p-4">
      <div className="flex flex-wrap items-center gap-3">
        <ToggleGroup
          aria-label="Szövegnézet"
          value={[layout]}
          onValueChange={(value) => {
            if (value[0] === "side" || value[0] === "combined")
              setLayout(value[0])
          }}
          variant="outline"
        >
          <ToggleGroupItem value="side">Egymás mellett</ToggleGroupItem>
          <ToggleGroupItem value="combined">Egyben</ToggleGroupItem>
        </ToggleGroup>
        <p>
          {stats.removed} szó törölve, {stats.added} szó hozzáadva
        </p>
      </div>
      {layout === "side" ? (
        <div className="grid min-w-0 grid-cols-2 gap-4">
          <TextCard
            title={review.before.label}
            parts={sideParts(parts, "before")}
          />
          <TextCard
            title={review.after.label}
            parts={sideParts(parts, "after")}
          />
        </div>
      ) : (
        <TextCard title="Változások" parts={parts} />
      )}
    </div>
  )
}
