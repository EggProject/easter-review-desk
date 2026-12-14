import { Circle, Square } from "lucide-react"
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group"
import type { MarkShape } from "@easter-review-desk-mcp/contract/domain/mark"

const shapes = [
  { shape: "rect", name: "Téglalap", icon: Square },
  { shape: "ellipse", name: "Kör", icon: Circle },
] as const

export function MarkShapePicker({
  shape,
  onChange,
}: {
  shape: MarkShape
  onChange: (shape: MarkShape) => void
}) {
  return (
    <ToggleGroup
      aria-label="A jelölés alakja"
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
          aria-label={item.name}
          className="px-1.5"
        >
          <item.icon />
        </ToggleGroupItem>
      ))}
    </ToggleGroup>
  )
}
