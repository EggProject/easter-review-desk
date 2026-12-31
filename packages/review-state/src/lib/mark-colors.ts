import type { TFunction } from "@easter-review-desk/translations/translations"
import { config } from "../config.ts"
import type { MarkColor, Marker } from "@easter-review-desk/domain-schemas/mark"

export function markColors(t: TFunction<"web">): { color: MarkColor; name: string }[] {
  return [
    { color: "red", name: t("editors.mark.red") },
    { color: "blue", name: t("editors.mark.blue") },
    { color: "green", name: t("editors.mark.green") },
    { color: "yellow", name: t("editors.mark.yellow") },
    { color: "purple", name: t("editors.mark.purple") },
  ]
}

export const defaultMarkColor: MarkColor = config.marks.color

export function markerColor(marker: Pick<Marker, "color">): MarkColor {
  return marker.color ?? defaultMarkColor
}

export const markColorClasses: Record<
  MarkColor,
  {
    outline: string
    border: string
    ring: string
    badge: string
    swatch: string
  }
> = {
  red: {
    outline: "outline-mark-red",
    border: "border-mark-red",
    ring: "ring-mark-red",
    badge: "bg-mark-red text-mark-red-foreground",
    swatch: "bg-mark-red",
  },
  blue: {
    outline: "outline-mark-blue",
    border: "border-mark-blue",
    ring: "ring-mark-blue",
    badge: "bg-mark-blue text-mark-blue-foreground",
    swatch: "bg-mark-blue",
  },
  green: {
    outline: "outline-mark-green",
    border: "border-mark-green",
    ring: "ring-mark-green",
    badge: "bg-mark-green text-mark-green-foreground",
    swatch: "bg-mark-green",
  },
  yellow: {
    outline: "outline-mark-yellow",
    border: "border-mark-yellow",
    ring: "ring-mark-yellow",
    badge: "bg-mark-yellow text-mark-yellow-foreground",
    swatch: "bg-mark-yellow",
  },
  purple: {
    outline: "outline-mark-purple",
    border: "border-mark-purple",
    ring: "ring-mark-purple",
    badge: "bg-mark-purple text-mark-purple-foreground",
    swatch: "bg-mark-purple",
  },
}
