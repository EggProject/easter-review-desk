import {
  BlendIcon, CheckIcon, Columns2Icon, ContrastIcon, EyeIcon, EyeOffIcon, PencilLineIcon,
  Rows2Icon, SlidersHorizontalIcon, SmartphoneIcon, SplitSquareHorizontalIcon, ZoomInIcon,
} from "lucide-react"
import type { ReactNode } from "react"
import { Button } from "@/components/ui/button"
import {
  Sheet, SheetClose, SheetContent, SheetDescription, SheetHeader, SheetTitle, SheetTrigger,
} from "@/components/ui/sheet"
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group"
import { config } from "@/config"
import { viewShowsMarks } from "@/lib/image-view"
import type { ImageSize, ImageView, ToolbarProps } from "./image-toolbar"

const modes = {
  side: { label: "Egymás mellett", icon: Columns2Icon },
  stack: { label: "Egymás alatt", icon: Rows2Icon },
  slider: { label: "Húzó", icon: SplitSquareHorizontalIcon },
  fade: { label: "Áttűnés", icon: BlendIcon },
  difference: { label: "Különbség", icon: ContrastIcon },
} satisfies Record<ImageView, { label: string; icon: typeof Columns2Icon }>

function zoomLabel(size: ImageSize) {
  return size === "fit" ? "Illesztés" : String(size) + "%"
}

function Choices<T extends number | string>({ label, choices, current, onSelect, disabled, itemLabel, children }: {
  label: string
  choices: readonly T[]
  current: T
  onSelect: (value: T) => void
  disabled?: boolean
  itemLabel: (value: T) => string
  children: (value: T) => ReactNode
}) {
  return (
    <ToggleGroup
      aria-label={label}
      className="w-full flex-wrap gap-1 rounded-xl bg-muted p-1"
      variant="segment"
      disabled={disabled}
      value={[String(current)]}
      onValueChange={([next]) => {
        const selected = choices.find((value) => String(value) === next)
        if (selected !== undefined) onSelect(selected)
      }}
    >
      {choices.map((value) => (
        <ToggleGroupItem
          key={value}
          value={String(value)}
          aria-label={itemLabel(value)}
          className="h-10 min-w-10 flex-auto px-1"
        >
          {children(value)}
        </ToggleGroupItem>
      ))}
    </ToggleGroup>
  )
}

const views: readonly ImageView[] = ["side", "stack", "slider", "fade", "difference"]

export function MobileImageToolbar({
  width, widths, setWidth, view, setView, size, setSize, marks, draftOpen,
}: ToolbarProps) {
  const { label, icon: Icon } = modes[view]
  return (
    <div data-testid="image-toolbar" className="grid gap-3">
      <Sheet>
        <SheetTrigger render={<Button variant="outline" className="h-12 w-full min-w-0 justify-between gap-1 px-2" />}>
          <span className="flex items-center gap-1"><SmartphoneIcon />{width}</span>
          <span className="flex min-w-0 items-center gap-1"><Icon /><span className="truncate">{label}</span></span>
          {size === "fit" ? <ZoomInIcon aria-label="Illesztés" /> : zoomLabel(size)}
          <SlidersHorizontalIcon aria-label="Képbeállítások" />
        </SheetTrigger>
        <SheetContent side="bottom" className="max-h-dvh overflow-y-auto rounded-t-2xl">
          <SheetHeader>
            <SheetTitle>Képbeállítások</SheetTitle>
            <SheetDescription>A választás azonnal látszik a képpáron.</SheetDescription>
          </SheetHeader>
          <div className="grid gap-4 px-4 pb-5">
            <div className="grid gap-1.5">
              <div className="flex items-center justify-between text-xs font-medium text-muted-foreground">
                <span>Szélesség</span><span className="font-mono">{width} px</span>
              </div>
              <Choices label="Szélesség" choices={widths} current={width} onSelect={setWidth}
                disabled={draftOpen} itemLabel={(w) => String(w) + " px"}>
                {(w) => w}
              </Choices>
            </div>
            <div className="grid gap-1.5">
              <div className="flex items-center justify-between text-xs font-medium text-muted-foreground">
                <span>Nézet</span><span>{label}</span>
              </div>
              <Choices label="Nézet" choices={views} current={view} onSelect={setView}
                disabled={draftOpen} itemLabel={(v) => modes[v].label}>
                {(v) => {
                  const Glyph = modes[v].icon
                  return <Glyph aria-hidden="true" className="size-5" />
                }}
              </Choices>
            </div>
            <Choices label="Méret" choices={config.image.zooms} current={size} onSelect={setSize} itemLabel={zoomLabel}>
              {zoomLabel}
            </Choices>
            <SheetClose render={<Button className="h-11" />}>
              <CheckIcon data-icon="inline-start" /> Kész
            </SheetClose>
          </div>
        </SheetContent>
      </Sheet>
      {viewShowsMarks(view) ? (
        <div className="flex gap-2">
          <Button className="h-10 flex-1" variant="outline" disabled={!marks.canToggleVisible}
            aria-pressed={marks.visible} onClick={() => { marks.setVisible(!marks.visible) }}>
            {marks.visible ? <EyeIcon data-icon="inline-start" /> : <EyeOffIcon data-icon="inline-start" />}
            Jelölések
          </Button>
          <Button className="h-10 flex-1" data-image-draw-toggle disabled={!marks.canDraw}
            aria-pressed={marks.drawing} onClick={() => { marks.toggleDrawing(!marks.drawing) }}>
            <PencilLineIcon data-icon="inline-start" />{marks.drawing ? "Mégse" : "Rajzolás"}
          </Button>
        </div>
      ) : (
        <p className="text-sm text-muted-foreground">Jelölni az egymás melletti vagy alatti nézetben lehet.</p>
      )}
    </div>
  )
}
