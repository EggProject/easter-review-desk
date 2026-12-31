import { useTranslation } from "@easter-review-desk/i18n/runtime"
import { useId } from "react"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Empty, EmptyHeader, EmptyTitle } from "@/components/ui/empty"
import { Item, ItemGroup } from "@/components/ui/item"
import { Separator } from "@/components/ui/separator"
import {
  DeleteMarkButton,
  EditMarkButton,
  MarkEditor,
  useMarkEditing,
} from "@/components/review/marks/mark-editor"
import { markColorClasses, markerColor } from "@easter-review-desk/review-state/lib/mark-colors"
import { formatTime, hasFrame, type TimedMarker } from "@easter-review-desk/review-state/lib/video-view"

type MarkerProps = {
  markers: readonly TimedMarker[]
  activeId?: string
  onSeek: (time: number) => void
}

export function VideoMarkerTrack({
  markers,
  activeId,
  duration,
  onSeek,
}: MarkerProps & { duration: number }) {
  const { t } = useTranslation("web")
  const hasDuration = Number.isFinite(duration) && duration > 0
  const markersByTime = new Map<number, TimedMarker[]>()
  if (hasDuration) {
    for (const marker of markers) {
      const group = markersByTime.get(marker.time)
      if (group) group.push(marker)
      else markersByTime.set(marker.time, [marker])
    }
  }

  return (
    <div role="group" aria-label={t("video.timeline")} className="relative grid min-h-6">
      <Separator className="absolute top-3" />
      {hasDuration &&
        Array.from(markersByTime, ([time, group]) => (
          <div
            key={time}
            className="relative col-start-1 row-start-1 flex w-fit -translate-x-1/2 flex-col items-center gap-1"
            style={{ left: `${String((time / duration) * 100)}%` }}
          >
            {group.map((marker) => (
              <Button
                key={marker.id}
                size="xs"
                variant={marker.id === activeId ? "default" : "outline"}
                aria-current={marker.id === activeId ? "true" : undefined}
                aria-label={t("video.marker", { n: marker.n, time: formatTime(time, t) })}
                onClick={() => {
                  onSeek(time)
                }}
              >
                {marker.n}
              </Button>
            ))}
          </div>
        ))}
    </div>
  )
}

export function VideoMarkerList({
  markers,
  activeId,
  onSeek,
  editReviewId,
}: MarkerProps & {
  /** The review whose marks the person may rewrite here. Left out where they cannot. */
  editReviewId?: string
}) {
  const { t } = useTranslation("web")
  const headingId = useId()
  const { editingId, setEditingId } = useMarkEditing()
  return (
    <section aria-labelledby={headingId} className="flex flex-col gap-2">
      <h2 id={headingId}>{t("video.marks")}</h2>
      {markers.length === 0 ? (
        <Empty>
          <EmptyHeader>
            <EmptyTitle>{t("video.noMarks")}</EmptyTitle>
          </EmptyHeader>
        </Empty>
      ) : (
        <ItemGroup aria-labelledby={headingId}>
          {markers.map((marker) =>
            editReviewId && editingId === marker.id ? (
              <div role="listitem" key={marker.id}>
                <MarkEditor
                  reviewId={editReviewId}
                  marker={marker}
                  look={hasFrame(marker) ? "color-and-shape" : "none"}
                  onClose={() => {
                    setEditingId(undefined)
                  }}
                />
              </div>
            ) : (
              <div
                role="listitem"
                key={marker.id}
                className="flex items-start gap-2"
              >
                <Item
                  data-testid="video-mark-row"
                  data-mark-id={marker.id}
                  data-mark-number={marker.n}
                  size="sm"
                  variant={marker.id === activeId ? "muted" : "outline"}
                  render={
                    <button
                      type="button"
                      aria-current={marker.id === activeId || undefined}
                      onClick={() => {
                        onSeek(marker.time)
                      }}
                    />
                  }
                  className="min-w-0 flex-1 items-start"
                >
                  {hasFrame(marker) ? (
                    <Badge
                      className={markColorClasses[markerColor(marker)].badge}
                    >
                      {marker.n}
                    </Badge>
                  ) : (
                    <Badge variant="outline">{marker.n}</Badge>
                  )}
                  <span className="flex min-w-0 flex-1 flex-col gap-1 text-left">
                    <span className="flex flex-wrap gap-2">
                      <span>{marker.author === "agent" ? t("author.agent") : t("author.user")}</span>
                      <span>{formatTime(marker.time, t)}</span>
                      {hasFrame(marker) && <span>{t("video.withFrame")}</span>}
                    </span>
                    <span className="wrap-break-word whitespace-pre-wrap">
                      {marker.note}
                    </span>
                  </span>
                </Item>
                {editReviewId && marker.author === "user" && (
                  <>
                    <EditMarkButton
                      marker={marker}
                      disabled={editingId !== undefined}
                      onEdit={() => {
                        setEditingId(marker.id)
                      }}
                    />
                    <DeleteMarkButton
                      reviewId={editReviewId}
                      marker={marker}
                      disabled={editingId !== undefined}
                    />
                  </>
                )}
              </div>
            )
          )}
        </ItemGroup>
      )}
    </section>
  )
}
