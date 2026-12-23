import { useTranslation } from "@easter-review-desk/i18n/runtime"
import { Circle, Square } from "lucide-react"
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group"
import type { MarkShape } from "@easter-review-desk/contract/domain/mark"

const shapes = [
  { shape: "rect", icon: Square },
  { shape: "ellipse", icon: Circle },
] as const

export function MarkShapePicker({
  shape,
  onChange,
}: {
  shape: MarkShape
  onChange: (shape: MarkShape) => void
}) {
  const { t } = useTranslation("web")
  return (
    <ToggleGroup
      aria-label={t("editors.mark.shape")}
      value={[shape]}
      onValueChange={(values) => {
        const next = shapes.find((item) => item.shape === values[0])
        if (next) onChange(next.shape)
      }}
      variant="outline"
      size="sm"
    >
      {shapes.map((item) => (
        <ToggleGroupItem
          key={item.shape}
          value={item.shape}
          aria-label={item.shape === "rect" ? t("editors.mark.rectangle") : t("editors.mark.circle")}
          className="px-1.5"
        >
          <item.icon />
        </ToggleGroupItem>
      ))}
    </ToggleGroup>
  )
}
