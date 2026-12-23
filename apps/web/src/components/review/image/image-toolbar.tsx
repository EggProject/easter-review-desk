import { PixelWidth } from "../pixel-width"
import { useTranslation } from "@easter-review-desk/i18n/runtime"
import { config } from "@/config"
import { useId, type ReactNode } from "react"
import { Alert, AlertDescription } from "@/components/ui/alert"
import { Field, FieldLabel } from "@/components/ui/field"
import { Switch } from "@/components/ui/switch"
import { Toggle } from "@/components/ui/toggle"
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group"
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip"
import { viewShowsMarks, type ImageView } from "@/lib/image-view"
import { useIsMobile } from "@/hooks/use-mobile"
import { MobileImageToolbar } from "./mobile-image-toolbar"
import type { ImageMarks } from "./use-image-marks"

export type { ImageView }
export type ImageSize = typeof config.image.zoom

export type ToolbarProps = {
  widths: number[]
  width: number
  setWidth: (value: number) => void
  paired: boolean
  view: ImageView
  setView: (value: ImageView) => void
  size: ImageSize
  setSize: (value: ImageSize) => void
  draftOpen: boolean
  marks: Pick<
    ImageMarks,
    "visible" | "setVisible" | "drawing" | "toggleDrawing" | "canDraw" | "canToggleVisible"
  >
}

function Option({
  value,
  hint,
  children,
}: {
  value: string
  hint: string
  children: ReactNode
}) {
  return (
    <Tooltip>
      <TooltipTrigger render={<ToggleGroupItem value={value} />}>
        {children}
      </TooltipTrigger>
      <TooltipContent {...config.popup}>{hint}</TooltipContent>
    </Tooltip>
  )
}

function MarkControls({ view, marks }: Pick<ToolbarProps, "view" | "marks">) {
  const { t } = useTranslation("web")
  const switchId = useId()
  return (
    <>
      <Field orientation="horizontal" className="w-auto">
        <Tooltip>
          <TooltipTrigger
            render={
              <Switch
                id={switchId}
                checked={marks.visible}
                onCheckedChange={marks.setVisible}
                disabled={!marks.canToggleVisible}
              />
            }
          />
          <TooltipContent {...config.popup}>
            {t("editors.image.toggleHint")}
          </TooltipContent>
        </Tooltip>
        <FieldLabel htmlFor={switchId}>{t("editors.mark.title")}</FieldLabel>
      </Field>
      {/* The focus returns to this toggle when a drawing ends. A tooltip opened by that focus
          would take the next Escape, which has to leave the screen. */}
      <Tooltip
        onOpenChange={(open, details) => {
          if (open && details.reason === "trigger-focus") details.cancel()
        }}
      >
        <TooltipTrigger
          render={
            <Toggle
              data-image-draw-toggle
              variant="outline"
              pressed={marks.drawing}
              onPressedChange={marks.toggleDrawing}
              disabled={!marks.canDraw}
            />
          }
        >
          {t("editors.mark.draw")}
        </TooltipTrigger>
        <TooltipContent {...config.popup}>
          {t("editors.image.drawHint")}
        </TooltipContent>
      </Tooltip>
      {!viewShowsMarks(view) && (
        <Alert>
          <AlertDescription>
            {t("editors.image.marksHint")}
          </AlertDescription>
        </Alert>
      )}
    </>
  )
}

function ImageWidth({
  widths,
  width,
  setWidth,
  draftOpen,
}: Pick<ToolbarProps, "widths" | "width" | "setWidth" | "draftOpen">) {
  const { t } = useTranslation("web")
  return (
    <ToggleGroup
      aria-label={t("editors.image.width")}
      disabled={draftOpen}
      value={[String(width)]}
      onValueChange={(values) => {
        if (values[0]) setWidth(Number(values[0]))
      }}
      variant="outline"
      className="flex-wrap"
    >
      {widths.map((item) => (
        <Option
          key={item}
          value={String(item)}
          hint={t("editors.image.widthHint", { width: item })}
        >
          <PixelWidth width={item} />
        </Option>
      ))}
    </ToggleGroup>
  )
}

export function ImageToolbar(props: ToolbarProps) {
  const mobile = useIsMobile()
  if (mobile && props.paired) return <MobileImageToolbar {...props} />
  return <InlineImageToolbar {...props} />
}

function InlineImageToolbar({
  widths,
  width,
  setWidth,
  paired,
  view,
  setView,
  size,
  setSize,
  draftOpen,
  marks,
}: ToolbarProps) {
  const { t } = useTranslation("web")
  function zoomHint(zoom: ImageSize) {
    if (zoom === "fit") return t("editors.image.fitHint")
    if (zoom === 100) return t("editors.image.originalHint")
    if (zoom === 200) return t("editors.image.doubleHint")
    return t("editors.image.zoomHint", { zoom })
  }
  return (
    <div
      data-testid="image-toolbar"
      className="flex flex-wrap items-center gap-3"
    >
      <ImageWidth {...{ widths, width, setWidth, draftOpen }} />
      {paired && (
        <ToggleGroup
          aria-label={t("editors.image.view")}
          disabled={draftOpen}
          value={[view]}
          onValueChange={(values) => {
            if (values[0] === "side" || values[0] === "stack" || values[0] === "slider" || values[0] === "fade" || values[0] === "difference")
              setView(values[0])
          }}
          variant="outline"
          className="flex-wrap"
        >
          <Option value={"side" satisfies ImageView} hint={t("editors.image.sideHint")}>
            {t("editors.side")}
          </Option>
          <Option
            value={"stack" satisfies ImageView}
            hint={t("editors.image.stackHint")}
          >
            {t("editors.image.stack")}
          </Option>
          <Option
            value={"slider" satisfies ImageView}
            hint={t("editors.image.sliderHint")}
          >
            {t("editors.image.slider")}
          </Option>
          <Option
            value={"fade" satisfies ImageView}
            hint={t("editors.image.fadeHint")}
          >
            {t("editors.image.fade")}
          </Option>
          <Option
            value={"difference" satisfies ImageView}
            hint={t("editors.image.differenceHint")}
          >
            {t("editors.image.difference")}
          </Option>
        </ToggleGroup>
      )}
      <ToggleGroup
        aria-label={t("editors.image.size")}
        value={[String(size)]}
        onValueChange={(values) => {
          const choice = config.image.zooms.find((zoom) => String(zoom) === values[0])
          if (choice !== undefined) setSize(choice)
        }}
        variant="outline"
        className="flex-wrap"
      >
        {config.image.zooms.map((zoom) => (
          <Option key={zoom} value={String(zoom)} hint={zoomHint(zoom)}>
            {zoom === "fit" ? t("editors.fit") : `${String(zoom)}%`}
          </Option>
        ))}
      </ToggleGroup>
      <MarkControls view={view} marks={marks} />
    </div>
  )
}
