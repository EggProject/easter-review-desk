import { useTranslation } from "@easter-review-desk/i18n/runtime"
import { config } from "@easter-review-desk/review-state/config"
import { useRef, useState, type PointerEvent } from "react"
import { cn } from "cn"
import { Badge } from "@/components/ui/badge"
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip"
import {
  defaultMarkColor,
  markColorClasses,
  markerColor,
} from "@easter-review-desk/review-state/lib/mark-colors"
import { clampFraction, rectFromDrag } from "@easter-review-desk/review-state/lib/mark-view-drag"
import { markerShape } from "@easter-review-desk/review-state/lib/mark-view"
import type {
  Marker,
  MarkColor,
  MarkShape,
} from "@easter-review-desk/domain-schemas/mark"

export type MarkerRect = Pick<Marker, "x" | "y" | "w" | "h">
/** The colour and the shape the next frame is drawn with. */
export type MarkPen = { color: MarkColor; shape: MarkShape }

function shapeClass(shape: MarkShape) {
  return shape === "ellipse" && "rounded-[50%]"
}

function percentage(value: number) {
  return `${String(value * 100)}%`
}

function rectangleStyle(rect: MarkerRect) {
  return {
    left: percentage(rect.x),
    top: percentage(rect.y),
    width: percentage(rect.w),
    height: percentage(rect.h),
  }
}

function MarkButton({
  marker,
  label,
  selected,
  drawing,
  onSelect,
}: {
  marker: Marker
  label: string
  selected: boolean
  drawing: boolean
  onSelect: () => void
}) {
  const { t } = useTranslation("web")
  return (
    <Tooltip>
      <TooltipTrigger
        render={
          <button
            type="button"
            aria-label={t("editors.mark.target", { n: marker.n, label })}
            aria-current={selected || undefined}
            className={cn(
              "absolute cursor-pointer outline-2 -outline-offset-2 focus-visible:ring-2 focus-visible:ring-ring",
              markColorClasses[markerColor(marker)].outline,
              shapeClass(markerShape(marker)),
              selected && "ring-2",
              selected && markColorClasses[markerColor(marker)].ring,
              drawing && "pointer-events-none"
            )}
            style={rectangleStyle(marker)}
            onClick={onSelect}
          />
        }
      >
        <Badge
          variant={marker.author === "agent" ? "default" : "secondary"}
          className={cn(
            "absolute top-0 left-0 -translate-y-full",
            markColorClasses[markerColor(marker)].badge
          )}
        >
          {marker.n}
        </Badge>
      </TooltipTrigger>
      <TooltipContent {...config.popup}>{marker.note}</TooltipContent>
    </Tooltip>
  )
}

function pointerPosition(event: PointerEvent<HTMLDivElement>) {
  const bounds = event.currentTarget.getBoundingClientRect()
  return {
    x: clampFraction((event.clientX - bounds.left) / bounds.width),
    y: clampFraction((event.clientY - bounds.top) / bounds.height),
  }
}

type Point = ReturnType<typeof pointerPosition>
type Drag = { id: number; start: Point }

function previewStyle(start: Point, end: Point) {
  return {
    left: percentage(Math.min(start.x, end.x)),
    top: percentage(Math.min(start.y, end.y)),
    right: percentage(1 - Math.max(start.x, end.x)),
    bottom: percentage(1 - Math.max(start.y, end.y)),
  }
}

function DrawingSurface({
  pen,
  onFinish,
}: {
  pen: MarkPen
  onFinish: (rect: MarkerRect | null) => void
}) {
  const active = useRef<Drag | null>(null)
  const [preview, setPreview] = useState<ReturnType<typeof previewStyle>>()

  function cancel(event: PointerEvent<HTMLDivElement>) {
    if (active.current?.id !== event.pointerId) return
    active.current = null
    setPreview(undefined)
  }

  return (
    <div
      aria-hidden="true"
      className="absolute inset-0 cursor-crosshair touch-none"
      onPointerDown={(event) => {
        if (event.button !== 0 || !event.isPrimary || active.current) return
        event.currentTarget.setPointerCapture(event.pointerId)
        active.current = { id: event.pointerId, start: pointerPosition(event) }
      }}
      onPointerMove={(event) => {
        if (active.current?.id !== event.pointerId) return
        setPreview(previewStyle(active.current.start, pointerPosition(event)))
      }}
      onPointerUp={(event) => {
        if (active.current?.id !== event.pointerId) return
        const rect = rectFromDrag(active.current.start, pointerPosition(event))
        cancel(event)
        onFinish(rect)
      }}
      onPointerCancel={cancel}
      onLostPointerCapture={cancel}
    >
      {preview && (
        <div
          data-mark-preview
          className={cn(
            "pointer-events-none absolute outline-2 -outline-offset-2",
            markColorClasses[pen.color].outline,
            shapeClass(pen.shape)
          )}
          style={preview}
        />
      )}
    </div>
  )
}

export function PictureMarkOverlay({
  marks,
  draft,
  pen,
  drawing = false,
  selectedId,
  label = "",
  onSelect,
  onFinish,
}: {
  marks: Marker[]
  draft?: (MarkerRect & Partial<MarkPen>) | null
  /** Left out, a frame is drawn as the last one was, or as a blue rectangle. */
  pen?: MarkPen
  drawing?: boolean
  selectedId?: string
  label?: string
  onSelect?: (id: string) => void
  onFinish?: (rect: MarkerRect | null) => void
}) {
  return (
    <>
      {marks.map((marker) =>
        onSelect ? (
          <MarkButton
            key={marker.id}
            marker={marker}
            label={label}
            selected={selectedId === marker.id}
            drawing={drawing}
            onSelect={() => {
              onSelect(marker.id)
            }}
          />
        ) : (
          <div
            key={marker.id}
            aria-hidden="true"
            className={cn(
              "pointer-events-none absolute outline-2 -outline-offset-2",
              markColorClasses[markerColor(marker)].outline,
              shapeClass(markerShape(marker))
            )}
            style={rectangleStyle(marker)}
          >
            <Badge
              variant={marker.author === "agent" ? "default" : "secondary"}
              className={cn(
                "absolute top-0 left-0 -translate-y-full",
                markColorClasses[markerColor(marker)].badge
              )}
            >
              {marker.n}
            </Badge>
          </div>
        )
      )}
      {draft && drawing && (
        <div
          data-mark-draft
          aria-hidden="true"
          className={cn(
            "pointer-events-none absolute outline-2 -outline-offset-2",
            markColorClasses[draft.color ?? defaultMarkColor].outline,
            shapeClass(draft.shape ?? "rect")
          )}
          style={rectangleStyle(draft)}
        />
      )}
      {drawing && onFinish && (
        <DrawingSurface
          pen={
            pen ?? {
              color: draft?.color ?? defaultMarkColor,
              shape: draft?.shape ?? "rect",
            }
          }
          onFinish={(rect) => {
            onFinish(rect)
          }}
        />
      )}
    </>
  )
}
