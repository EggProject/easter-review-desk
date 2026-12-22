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

function zoomHint(zoom: ImageSize): string {
  if (zoom === "fit") return "A kép a rendelkezésre álló helyhez igazodik, de az eredeti méreténél nem lesz nagyobb."
  if (zoom === 100) return "A kép az eredeti méretében látszik."
  if (zoom === 200) return "A kép kétszeres méretben látszik."
  return `A kép az eredeti méret ${String(zoom)}%-ában látszik.`
}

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
            Megmutatja vagy elrejti a képre rajzolt jelöléseket. Rajzolni csak
            látható jelölések mellett lehet.
          </TooltipContent>
        </Tooltip>
        <FieldLabel htmlFor={switchId}>Jelölések</FieldLabel>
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
          Jelölés rajzolása
        </TooltipTrigger>
        <TooltipContent {...config.popup}>
          Húzz keretet a képre, és írd mellé, mit látsz ott.
        </TooltipContent>
      </Tooltip>
      {!viewShowsMarks(view) && (
        <Alert>
          <AlertDescription>
            A jelölések az Egymás mellett és az Egymás alatt nézetben látszanak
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
  return (
    <ToggleGroup
      aria-label="Szélesség"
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
          hint={`A ${String(item)} képpont széles képernyőn készült képek.`}
        >
          {item} px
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
  return (
    <div
      data-testid="image-toolbar"
      className="flex flex-wrap items-center gap-3"
    >
      <ImageWidth {...{ widths, width, setWidth, draftOpen }} />
      {paired && (
        <ToggleGroup
          aria-label="Nézet"
          disabled={draftOpen}
          value={[view]}
          onValueChange={(values) => {
            if (values[0] === "side" || values[0] === "stack" || values[0] === "slider" || values[0] === "fade" || values[0] === "difference")
              setView(values[0])
          }}
          variant="outline"
          className="flex-wrap"
        >
          <Option value="side" hint="A két kép egymás mellett áll.">
            Egymás mellett
          </Option>
          <Option
            value="stack"
            hint="A két kép egymás alatt áll, mindegyik a teljes szélességet kapja."
          >
            Egymás alatt
          </Option>
          <Option
            value="slider"
            hint="A két kép egymáson van, a fogantyú húzásával váltasz köztük."
          >
            Húzó
          </Option>
          <Option
            value="fade"
            hint="A két kép egymáson van, a csúszkával állítod, melyik mennyire látszik."
          >
            Áttűnés
          </Option>
          <Option
            value="difference"
            hint="Csak az eltérés látszik: ami egyezik, fekete, ami eltér, világos."
          >
            Különbség
          </Option>
        </ToggleGroup>
      )}
      <ToggleGroup
        aria-label="Méret"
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
            {zoom === "fit" ? "Illesztés" : `${String(zoom)}%`}
          </Option>
        ))}
      </ToggleGroup>
      <MarkControls view={view} marks={marks} />
    </div>
  )
}
