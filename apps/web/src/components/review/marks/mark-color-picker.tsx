import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group"
import { markColorClasses, markColors } from "@/lib/mark-colors"
import { cn } from "cn"
import type { MarkColor } from "@easter-review-desk-mcp/contract/domain/mark"

export function MarkColorPicker({
  color,
  onChange,
}: {
  color: MarkColor
  onChange: (color: MarkColor) => void
}) {
  return (
    <ToggleGroup
      aria-label="A jelölés színe"
      value={[color]}
      onValueChange={(values) => {
        const next = markColors.find((item) => item.color === values[0])
        if (next) onChange(next.color)
      }}
      variant="outline"
      size="sm"
    >
      {markColors.map((item) => (
        <ToggleGroupItem
          key={item.color}
          value={item.color}
          aria-label={item.name}
          className="px-1.5"
        >
          <span
            aria-hidden="true"
            className={cn(
              "size-4 rounded-full",
              markColorClasses[item.color].swatch
            )}
          />
        </ToggleGroupItem>
      ))}
    </ToggleGroup>
  )
}
