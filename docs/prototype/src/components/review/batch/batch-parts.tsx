import { cn } from "cn"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import {
  Card,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from "@/components/ui/card"
import { Empty, EmptyHeader, EmptyTitle } from "@/components/ui/empty"
import { Progress, ProgressLabel } from "@/components/ui/progress"
import { ScrollArea } from "@/components/ui/scroll-area"
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group"
import { batchWidths } from "@/lib/batch-view"
import { batchProgress } from "@/lib/review-logic"
import type { BatchReview, Frame } from "@/lib/types"

export function BatchProgress({ review }: { review: BatchReview }) {
  const { total, open, change } = batchProgress(review)
  return (
    <Progress value={total ? ((total - open) / total) * 100 : 0}>
      <ProgressLabel>
        {total - open} / {total} átnézve, {change} változtatás
      </ProgressLabel>
    </Progress>
  )
}

export function BatchToolbar({
  review,
  width,
  onWidth,
  disabled,
}: {
  review: BatchReview
  width: number | "all"
  onWidth(width: number | "all"): void
  disabled: boolean
}) {
  return (
    <div className="flex flex-col gap-3">
      <ToggleGroup
        aria-label="Képszélesség"
        disabled={disabled}
        value={[String(width)]}
        onValueChange={(value) => {
          if (value.length)
            onWidth(value[0] === "all" ? "all" : Number(value[0]))
        }}
      >
        <ToggleGroupItem value="all">Mind</ToggleGroupItem>
        {batchWidths(review).map((item) => (
          <ToggleGroupItem key={item} value={String(item)}>
            {item} px
          </ToggleGroupItem>
        ))}
      </ToggleGroup>
      <BatchProgress review={review} />
    </div>
  )
}

export function Verdict({ frame }: { frame: Frame }) {
  if (!frame.verdict) return null
  return (
    <Badge variant="secondary">
      {frame.verdict === "ok" ? "Rendben" : "Változtatás kell"}
    </Badge>
  )
}

export function FrameGrid({
  frames,
  selectedId,
  onSelect,
  wide,
  selectionDisabled,
}: {
  frames: Frame[]
  selectedId?: string
  onSelect(id: string): void
  wide: boolean
  selectionDisabled: boolean
}) {
  if (!frames.length)
    return (
      <Empty>
        <EmptyHeader>
          <EmptyTitle>Nincs megjeleníthető kép</EmptyTitle>
        </EmptyHeader>
      </Empty>
    )
  return (
    <ScrollArea className={cn(wide ? "h-full min-h-0" : "max-h-96")}>
      <div className="grid grid-cols-2 gap-3 p-1">
        {frames.map((frame) => (
          <Card key={frame.id} size="sm" onClick={() => onSelect(frame.id)}>
            <CardHeader>
              <CardTitle>{frame.page}</CardTitle>
              <CardDescription>{frame.shot.width} px</CardDescription>
            </CardHeader>
            <CardContent>
              <img
                src={frame.shot.src}
                alt={`${frame.page}, ${frame.shot.width} px`}
                className="w-full"
              />
            </CardContent>
            <CardFooter className="flex flex-wrap gap-2">
              <Verdict frame={frame} />
              <Button
                variant={selectedId === frame.id ? "default" : "outline"}
                aria-current={selectedId === frame.id || undefined}
                aria-label={`${frame.page}, ${frame.shot.width} px kiválasztása`}
                disabled={selectionDisabled && selectedId !== frame.id}
                focusableWhenDisabled
                className="aria-disabled:opacity-50"
              >
                Kiválasztás
              </Button>
            </CardFooter>
          </Card>
        ))}
      </div>
    </ScrollArea>
  )
}
