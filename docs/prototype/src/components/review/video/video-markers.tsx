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
import { markColorClasses, markerColor } from "@/lib/mark-colors"
import { hasFrame } from "@/lib/mark-view"
import { formatTime, type TimedMarker } from "@/lib/video-view"

type MarkerProps = {
  markers: TimedMarker[]
  activeId?: string
  onSeek(time: number): void
}

export function VideoMarkerTrack({
  markers,
  activeId,
  duration,
  onSeek,
}: MarkerProps & { duration: number }) {
  const markersByTime = new Map<number, TimedMarker[]>()
  for (const marker of markers) {
    const group = markersByTime.get(marker.time)
    if (group) group.push(marker)
    else markersByTime.set(marker.time, [marker])
  }

  return (
    <div role="group" aria-label="Idővonal" className="relative grid min-h-6">
      <Separator className="absolute top-3" />
      {Array.from(markersByTime, ([time, group]) => (
        <div
          key={time}
          className="relative col-start-1 row-start-1 flex w-fit -translate-x-1/2 flex-col items-center gap-1"
          style={{ left: `${(time / duration) * 100}%` }}
        >
          {group.map((marker) => (
            <Button
              key={marker.id}
              size="xs"
              variant={marker.id === activeId ? "default" : "outline"}
              aria-current={marker.id === activeId ? "true" : undefined}
              aria-label={`${marker.n}. jelölés, ${formatTime(time)}`}
              onClick={() => onSeek(time)}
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
  const headingId = useId()
  const { editingId, setEditingId } = useMarkEditing()
  return (
    <section aria-labelledby={headingId} className="flex flex-col gap-2">
      <h2 id={headingId}>Jelölések</h2>
      {markers.length === 0 ? (
        <Empty>
          <EmptyHeader>
            <EmptyTitle>Még nincsenek jelölések</EmptyTitle>
          </EmptyHeader>
        </Empty>
      ) : (
        <ItemGroup>
          {markers.map((marker) =>
            editReviewId && editingId === marker.id ? (
              <div role="listitem" key={marker.id}>
                <MarkEditor
                  reviewId={editReviewId}
                  marker={marker}
                  look={hasFrame(marker) ? "color-and-shape" : "none"}
                  onClose={() => setEditingId(undefined)}
                />
              </div>
            ) : (
              <div
                role="listitem"
                key={marker.id}
                className="flex items-start gap-2"
              >
                <Item
                  size="sm"
                  variant={marker.id === activeId ? "muted" : "outline"}
                  render={<button type="button" />}
                  className="min-w-0 flex-1 items-start"
                  aria-current={marker.id === activeId ? "true" : undefined}
                  onClick={() => onSeek(marker.time)}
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
                      <span>{marker.author === "agent" ? "Agent" : "Te"}</span>
                      <span>{formatTime(marker.time)}</span>
                      {hasFrame(marker) && <span>kerettel</span>}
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
                      onEdit={() => setEditingId(marker.id)}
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
