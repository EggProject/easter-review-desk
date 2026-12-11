import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group"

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
}: ToolbarProps) {
  return (
    <div className="flex flex-wrap items-center gap-3">
      <ToggleGroup
        aria-label="Szélesség"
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
      {paired && (
        <ToggleGroup
          aria-label="Nézet"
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
    </div>
  )
}
