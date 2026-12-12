import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group"

export function HtmlWidthToggle({
  widths,
  width,
  onChange,
  disabled,
}: {
  widths: number[]
  width: number | "fit"
  onChange(width: number | "fit"): void
  disabled?: boolean
}) {
  return (
    <ToggleGroup
      aria-label="Nézet szélessége"
      disabled={disabled}
      value={[String(width)]}
      onValueChange={(value) => {
        if (value[0]) onChange(value[0] === "fit" ? "fit" : Number(value[0]))
      }}
      variant="outline"
      className="max-w-full flex-wrap"
    >
      <ToggleGroupItem value="fit">Illesztés</ToggleGroupItem>
      {widths.map((item) => (
        <ToggleGroupItem key={item} value={String(item)}>
          {item} px
        </ToggleGroupItem>
      ))}
    </ToggleGroup>
  )
}
