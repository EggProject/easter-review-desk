import { useTranslation } from "@easter-review-desk/i18n/runtime"
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group"
import { markColorClasses, markColors } from "@easter-review-desk/review-state/lib/mark-colors"
import { cn } from "cn"
import type { MarkColor } from "@easter-review-desk/domain-schemas/mark"

export function MarkColorPicker({
  color,
  onChange,
}: {
  color: MarkColor
  onChange: (color: MarkColor) => void
}) {
  const { t } = useTranslation("web")
  const colors = markColors(t)
  return (
    <ToggleGroup
      aria-label={t("editors.mark.color")}
      value={[color]}
      onValueChange={(values) => {
        const next = colors.find((item) => item.color === values[0])
        if (next) onChange(next.color)
      }}
      variant="outline"
      size="sm"
    >
      {colors.map((item) => (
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
