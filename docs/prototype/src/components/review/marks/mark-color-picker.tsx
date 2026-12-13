import { useId } from "react"
import { Field, FieldLabel } from "@/components/ui/field"
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group"
import { markColorClasses, markColors } from "@/lib/mark-colors"
import { cn } from "cn"
import type { MarkColor } from "@/lib/types"

export function MarkColorPicker({
  color,
  onChange,
}: {
  color: MarkColor
  onChange(color: MarkColor): void
}) {
  const labelId = useId()
  return (
    <Field>
      <FieldLabel id={labelId}>A jelölés színe</FieldLabel>
      <ToggleGroup
        aria-labelledby={labelId}
        value={[color]}
        onValueChange={(values) => {
          const next = markColors.find((item) => item.color === values[0])
          if (next) onChange(next.color)
        }}
        variant="outline"
      >
        {markColors.map((item) => (
          <ToggleGroupItem
            key={item.color}
            value={item.color}
            aria-label={item.name}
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
    </Field>
  )
}
