import { PixelWidth } from "../pixel-width"
import { Fragment } from "react"
import { Trans, useTranslation } from "@easter-review-desk/i18n/runtime"
import { ScrollArea as ScrollAreaPrimitive } from "@base-ui/react/scroll-area"
import { cn } from "cn"
import type { Frame } from "@easter-review-desk/domain-schemas/media"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import {
  Card,
  CardAction,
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
import {
  batchProgress,
  batchWidths,
  type BatchReview,
} from "@easter-review-desk/review-state/lib/batch-view"

export function BatchProgress({ review }: { review: BatchReview }) {
  const { total, open, change } = batchProgress(review)
  return (
    <Progress value={total ? ((total - open) / total) * 100 : 0}>
      <ProgressLabel>
        <Trans ns="web" i18nKey="editors.batch.progress" count={change} values={{ reviewed: total - open, total }} components={{ part: <Fragment /> }} />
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
  onWidth: (width: number | "all") => void
  disabled: boolean
}) {
  const { t } = useTranslation("web")
  return (
    <div className="flex flex-col gap-3">
      <ToggleGroup
        aria-label={t("editors.batch.width")}
        disabled={disabled}
        value={[String(width)]}
        onValueChange={(value) => {
          if (!disabled && value.length)
            onWidth(value[0] === "all" ? "all" : Number(value[0]))
        }}
      >
        <ToggleGroupItem value={"all" satisfies typeof width} disabled={disabled}>{t("editors.batch.all")}</ToggleGroupItem>
        {batchWidths(review).map((item) => (
          <ToggleGroupItem key={item} value={String(item)} disabled={disabled}>
            <PixelWidth width={item} />
          </ToggleGroupItem>
        ))}
      </ToggleGroup>
      <BatchProgress review={review} />
    </div>
  )
}

export function Verdict({ frame }: { frame: Frame }) {
  const { t } = useTranslation("web")
  if (!frame.verdict) return null
  return (
    <Badge variant="secondary">
      {frame.verdict === "ok" ? t("editors.batch.ok") : t("editors.batch.needsChange")}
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
  onSelect: (id: string) => void
  wide: boolean
  selectionDisabled: boolean
}) {
  const { t } = useTranslation("web")
  if (!frames.length)
    return (
      <Empty>
        <EmptyHeader>
          <EmptyTitle>{t("editors.batch.empty")}</EmptyTitle>
        </EmptyHeader>
      </Empty>
    )
  return (
    <ScrollArea
      data-batch-list
      className={cn(
        wide
          ? "h-full min-h-0"
          : "*:data-[slot=scroll-area-viewport]:overflow-visible!"
      )}
    >
      <ScrollAreaPrimitive.Content
        className={cn("flex flex-col gap-3 p-1", wide && "pe-4")}
        style={{ minWidth: "auto" }}
      >
        {frames.map((frame) => (
          <Card
            key={frame.id}
            size="sm"
            className={cn(
              !selectionDisabled && "cursor-pointer",
              selectedId === frame.id && "outline-2 outline-primary-text"
            )}
            onClick={() => {
              onSelect(frame.id)
            }}
          >
            <CardHeader>
              <CardTitle className="wrap-anywhere">{frame.page}</CardTitle>
              <CardDescription><PixelWidth width={frame.shot.width} /></CardDescription>
              {selectedId === frame.id && (
                <CardAction>
                  <Badge>{t("editors.batch.active")}</Badge>
                </CardAction>
              )}
            </CardHeader>
            <CardContent>
              <img
                src={frame.shot.src}
                alt={t("editors.frame", { page: frame.page, width: frame.shot.width })}
                className="w-full"
              />
            </CardContent>
            <CardFooter className="flex flex-wrap gap-2">
              <Verdict frame={frame} />
              <Button
                variant={selectedId === frame.id ? "default" : "outline"}
                aria-current={selectedId === frame.id || undefined}
                aria-label={t("editors.batch.selectLabel", { page: frame.page, width: frame.shot.width })}
                disabled={selectionDisabled && selectedId !== frame.id}
                focusableWhenDisabled
                className="aria-disabled:opacity-50"
              >
                {t("editors.batch.select")}
              </Button>
            </CardFooter>
          </Card>
        ))}
      </ScrollAreaPrimitive.Content>
    </ScrollArea>
  )
}
