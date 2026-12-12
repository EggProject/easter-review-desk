import { useId } from "react"
import { Alert, AlertDescription } from "@/components/ui/alert"
import { Field, FieldLabel } from "@/components/ui/field"
import { Switch } from "@/components/ui/switch"
import { Toggle } from "@/components/ui/toggle"
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group"
import type { useImageMarks } from "./use-image-marks"

export type ImageView = "side" | "slider" | "fade" | "difference"
export type ImageSize = "fit" | "100" | "200"

type ToolbarProps = {
  widths: number[]
  width: number
  setWidth(value: number): void
  paired: boolean
  view: ImageView
  setView(value: ImageView): void
  size: ImageSize
  setSize(value: ImageSize): void
  draftOpen: boolean
  marks: Pick<
    ReturnType<typeof useImageMarks>,
    "visible" | "setVisible" | "drawing" | "toggleDrawing" | "canDraw"
  >
}

function MarkControls({ view, marks }: Pick<ToolbarProps, "view" | "marks">) {
  const switchId = useId()
  return (
    <>
      <Field orientation="horizontal" className="w-auto">
        <Switch
          id={switchId}
          checked={marks.visible}
          onCheckedChange={marks.setVisible}
          disabled={view !== "side"}
        />
        <FieldLabel htmlFor={switchId}>Jelölések</FieldLabel>
      </Field>
      <Toggle
        data-image-draw-toggle
        variant="outline"
        pressed={marks.drawing}
        onPressedChange={marks.toggleDrawing}
        disabled={!marks.canDraw}
      >
        Jelölés rajzolása
      </Toggle>
      {view !== "side" && (
        <Alert>
          <AlertDescription>
            A jelölések az Egymás mellett nézetben látszanak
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
        <ToggleGroupItem key={item} value={String(item)}>
          {item} px
        </ToggleGroupItem>
      ))}
    </ToggleGroup>
  )
}

export function ImageToolbar({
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
    <div className="flex flex-wrap items-center gap-3">
      <ImageWidth {...{ widths, width, setWidth, draftOpen }} />
      {paired && (
        <ToggleGroup
          aria-label="Nézet"
          disabled={draftOpen}
          value={[view]}
          onValueChange={(values) => {
            if (values[0]) setView(values[0] as ImageView)
          }}
          variant="outline"
          className="flex-wrap"
        >
          <ToggleGroupItem value="side">Egymás mellett</ToggleGroupItem>
          <ToggleGroupItem value="slider">Húzó</ToggleGroupItem>
          <ToggleGroupItem value="fade">Áttűnés</ToggleGroupItem>
          <ToggleGroupItem value="difference">Különbség</ToggleGroupItem>
        </ToggleGroup>
      )}
      <ToggleGroup
        aria-label="Méret"
        value={[size]}
        onValueChange={(values) => {
          if (values[0]) setSize(values[0] as ImageSize)
        }}
        variant="outline"
        className="flex-wrap"
      >
        <ToggleGroupItem value="fit">Illesztés</ToggleGroupItem>
        <ToggleGroupItem value="100">100%</ToggleGroupItem>
        <ToggleGroupItem value="200">200%</ToggleGroupItem>
      </ToggleGroup>
      <MarkControls view={view} marks={marks} />
    </div>
  )
}
