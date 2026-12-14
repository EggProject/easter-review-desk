import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group"

export function HtmlWidthToggle({
  widths,
  width,
  onChange,
  disabled,
}: {
  widths: readonly number[]
  width: number | "fit"
  onChange: (width: number | "fit") => void
  disabled?: boolean
}) {
  const items = [...new Set(widths)]
    .filter((value) => Number.isFinite(value) && value > 0)
    .sort((a, b) => a - b)

  return (
    <ToggleGroup
      aria-label="Nézet szélessége"
      disabled={disabled}
      value={[String(width)]}
      onValueChange={(value) => {
        const next = value[0]
        if (!next) return
        if (next === "fit") {
          onChange("fit")
          return
        }
        const parsed = Number(next)
        if (Number.isFinite(parsed) && parsed > 0) onChange(parsed)
      }}
      variant="outline"
      className="max-w-full flex-wrap"
    >
      <ToggleGroupItem value="fit">Illesztés</ToggleGroupItem>
      {items.map((item) => (
        <ToggleGroupItem key={item} value={String(item)}>
          {item} px
        </ToggleGroupItem>
      ))}
    </ToggleGroup>
  )
}
