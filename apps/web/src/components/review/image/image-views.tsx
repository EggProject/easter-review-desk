import { useTranslation } from "@easter-review-desk/i18n/react"
import { config } from "@/config"
import { config as reviewConfig } from "@easter-review-desk/review-state/config"
import { useState } from "react"
import { cn } from "cn"
import {
  CompareSlider,
  CompareSliderAfter,
  CompareSliderBefore,
  CompareSliderHandle,
  CompareSliderLabel,
} from "@/components/ui/compare-slider"
import { Empty, EmptyHeader, EmptyTitle } from "@/components/ui/empty"
import { ScrollArea, ScrollBar } from "@/components/ui/scroll-area"
import { Slider } from "@/components/ui/slider"
import { shotAt, viewShowsMarks, type ImageView } from "@easter-review-desk/review-state/lib/image-view"
import type { Shot, Side } from "@easter-review-desk/domain-schemas/media"
import { PictureMarkOverlay } from "@/components/review/marks/picture-mark-overlay"
import type { ImageSize } from "@easter-review-desk/review-state/image-toolbar-model"
import type { ImageMarks } from "@easter-review-desk/review-state/components/review/image/use-image-marks"

function MissingImage() {
  const { t } = useTranslation("web")
  return (
    <Empty>
      <EmptyHeader>
        <EmptyTitle>{t("editors.image.missing")}</EmptyTitle>
      </EmptyHeader>
    </Empty>
  )
}

function imageWidth(width: number, size: ImageSize) {
  if (size === "fit") return { width: "100%", maxWidth: width }
  return { width: width * (size / 100) }
}

function comparisonStageDimensions(shotA: Shot, shotB: Shot, size: ImageSize) {
  const stageWidth = Math.max(shotA.measuredWidth, shotB.measuredWidth)
  const stageHeight = Math.max(shotA.height, shotB.height)
  return {
    stageWidth,
    stageHeight,
    dimensions: {
      ...imageWidth(stageWidth, size),
      aspectRatio: `${String(stageWidth)} / ${String(stageHeight)}`,
    },
  }
}

function layerWidthStyle(shot: Shot, stageWidth: number) {
  const percent = stageWidth > 0 ? (shot.measuredWidth / stageWidth) * 100 : 100
  return { width: `${String(percent)}%` }
}

function unmatchedStripStyle(
  shotA: Shot,
  shotB: Shot,
  stageWidth: number,
  stageHeight: number
) {
  const wider = shotA.measuredWidth >= shotB.measuredWidth ? shotA : shotB
  const narrower = wider === shotA ? shotB : shotA
  const extraWidth = wider.measuredWidth - narrower.measuredWidth
  if (extraWidth <= 0) return null
  return {
    left: `${String((narrower.measuredWidth / stageWidth) * 100)}%`,
    width: `${String((extraWidth / stageWidth) * 100)}%`,
    height: `${String((wider.height / stageHeight) * 100)}%`,
  }
}

function SideBySide({
  sides,
  width,
  size,
  stacked,
  marks,
}: {
  sides: Side[]
  width: number
  size: ImageSize
  stacked: boolean
  marks: ImageMarks
}) {
  return (
    <div
      data-testid="image-side-by-side"
      className={cn("flex items-start gap-4", stacked && "flex-col")}
    >
      {sides.map((side) => {
        const shot = shotAt(side, width)
        // A fitted column is as wide as its picture at most, so two narrow pictures stand next to each other and not half a screen apart.
        const fitted = !stacked && size === "fit"
        return (
          <div
            key={side.id}
            data-side={side.id}
            className={cn(
              fitted ? "min-w-0" : "shrink-0",
              stacked && "max-w-full"
            )}
            style={
              fitted
                ? { flex: `0 1 ${String(shot?.width ?? width)}px` }
                : size === "fit"
                  ? undefined
                  : imageWidth(width, size)
            }
          >
            <p>{side.label}</p>
            {shot ? (
              <div
                key={shot.id}
                data-testid="image-shot-frame"
                className="relative"
                style={imageWidth(shot.width, size)}
              >
                <img
                  draggable={false}
                  data-testid="image-shot"
                  data-side={side.id}
                  src={shot.src}
                  alt={side.label}
                  width={shot.measuredWidth}
                  height={shot.height}
                  className="block h-auto max-w-full min-w-full"
                />
                <PictureMarkOverlay
                  marks={marks.visible ? marks.bySide[side.id] : []}
                  label={side.label}
                  selectedId={marks.selectedId}
                  onSelect={marks.select}
                  drawing={marks.canDraw && marks.drawing}
                  draft={marks.draft?.sideId === side.id ? marks.draft : null}
                  onFinish={(rect) => {
                    marks.finishDrag(side.id, rect)
                  }}
                />
              </div>
            ) : (
              <MissingImage />
            )}
          </div>
        )
      })}
    </div>
  )
}

function DragComparison({
  a,
  b,
  shotA,
  shotB,
  size,
}: {
  a: Side
  b: Side
  shotA: Shot
  shotB: Shot
  size: ImageSize
}) {
  const { t } = useTranslation("web")
  const { stageWidth, dimensions } = comparisonStageDimensions(
    shotA,
    shotB,
    size
  )
  return (
    <CompareSlider
      {...config.comparison}
      data-testid="image-drag-comparison"
      aria-label={t("editors.image.compare", { first: a.label, second: b.label })}
      style={dimensions}
    >
      <CompareSliderAfter>
        <img
          draggable={false}
          data-testid="image-layer"
          data-side="a"
          src={shotA.src}
          alt={a.label}
          className="block"
          style={layerWidthStyle(shotA, stageWidth)}
        />
      </CompareSliderAfter>
      <CompareSliderBefore>
        <img
          draggable={false}
          data-testid="image-layer"
          data-side="b"
          src={shotB.src}
          alt={b.label}
          className="block"
          style={layerWidthStyle(shotB, stageWidth)}
        />
      </CompareSliderBefore>
      <CompareSliderHandle />
      <CompareSliderLabel side="before">{a.label}</CompareSliderLabel>
      <CompareSliderLabel side="after">{b.label}</CompareSliderLabel>
    </CompareSlider>
  )
}

type ComparisonProps = {
  a: Side
  b: Side
  shotA: Shot
  shotB: Shot
  view: ImageView
  size: ImageSize
}

function Comparison({ a, b, shotA, shotB, view, size }: ComparisonProps) {
  const { t } = useTranslation("web")
  const [opacity, setOpacity] = useState([reviewConfig.image.opacityPct])
  const opacityValue = opacity[0] ?? reviewConfig.image.opacityPct
  const { stageWidth, stageHeight, dimensions } = comparisonStageDimensions(
    shotA,
    shotB,
    size
  )
  const strip =
    view === "difference"
      ? unmatchedStripStyle(shotA, shotB, stageWidth, stageHeight)
      : null
  return (
    <div data-testid="image-comparison" className="flex flex-col gap-3">
      {view === "fade" && (
        <div className="flex min-w-0 items-center gap-3 pr-4">
          <span>{a.label}</span>
          <Slider
            className="min-w-8 flex-1"
            aria-label={t("editors.image.fadeAmount")}
            value={opacity}
            onValueChange={(value) => {
              if (Array.isArray(value)) setOpacity(value)
            }}
          />
          <span>{b.label}</span>
        </div>
      )}
      {view === "difference" && (
        <div>
          <p>{t("editors.image.explainDifference")}</p>
          {shotA.height !== shotB.height && (
            <p>
              {t("editors.image.heightMismatch")}
            </p>
          )}
        </div>
      )}
      <div
        data-testid={view === "difference" ? "image-difference" : undefined}
        className="relative"
        style={dimensions}
      >
        <img
          draggable={false}
          data-testid="image-layer"
          data-side="a"
          src={shotA.src}
          alt={a.label}
          className="absolute top-0 left-0 block"
          style={{
            ...layerWidthStyle(shotA, stageWidth),
            ...(view === "fade"
              ? { opacity: opacityValue === 100 ? 0 : 1 }
              : undefined),
          }}
        />
        <img
          draggable={false}
          data-testid="image-layer"
          data-side="b"
          src={shotB.src}
          alt={b.label}
          className="absolute top-0 left-0 block"
          style={{
            ...layerWidthStyle(shotB, stageWidth),
            ...(view === "fade"
              ? { opacity: opacityValue / 100 }
              : { mixBlendMode: "difference" }),
          }}
        />
        {strip !== null && (
          // A full difference is white in both themes, so the unmatched strip is lit with literal white.
          <div
            data-testid="image-difference-strip"
            aria-hidden="true"
            className="pointer-events-none absolute top-0 bg-white"
            style={strip}
          />
        )}
      </div>
    </div>
  )
}

export function ImageViews({
  sides,
  width,
  view,
  size,
  marks,
}: {
  sides: Side[]
  width: number
  view: ImageView
  size: ImageSize
  marks: ImageMarks
}) {
  const a = sides.find((side) => side.id === "a")
  const b = sides.find((side) => side.id === "b")
  const shotA = a && shotAt(a, width)
  const shotB = b && shotAt(b, width)
  let content = <MissingImage />
  if (viewShowsMarks(view) || sides.length === 1)
    content = (
      <SideBySide
        sides={sides}
        width={width}
        size={size}
        stacked={view === "stack"}
        marks={marks}
      />
    )
  else if (a && b && shotA && shotB && view === "slider")
    content = (
      <DragComparison a={a} b={b} shotA={shotA} shotB={shotB} size={size} />
    )
  else if (a && b && shotA && shotB)
    content = (
      <Comparison
        a={a}
        b={b}
        shotA={shotA}
        shotB={shotB}
        view={view}
        size={size}
      />
    )
  // Only sideways: the review's own scroll area scrolls the pictures up and down.
  return (
    <ScrollArea data-testid="image-views" data-view={view} className="w-full">
      {content}
      <ScrollBar orientation="horizontal" />
    </ScrollArea>
  )
}
