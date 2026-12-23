import { PixelWidth } from "../pixel-width"
import { useTranslation } from "@easter-review-desk/i18n/runtime"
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
  const { t } = useTranslation("web")
  return (
    <ToggleGroup
      aria-label={t("editors.html.viewWidth")}
      disabled={disabled}
      value={[String(width)]}
      onValueChange={(value) => {
        const next = value[0]
        if (!next) return
        onChange(next === "fit" ? "fit" : Number(next))
      }}
      variant="outline"
      className="max-w-full flex-wrap"
    >
      <ToggleGroupItem value={"fit" satisfies typeof width}>{t("editors.fit")}</ToggleGroupItem>
      {widths.map((item) => (
        <ToggleGroupItem key={item} value={String(item)}>
          <PixelWidth width={item} />
        </ToggleGroupItem>
      ))}
    </ToggleGroup>
  )
}
