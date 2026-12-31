import { useTranslation } from "@easter-review-desk/i18n/runtime"
import { cn } from "cn"
import type { MarkColor, MarkPicture } from "@easter-review-desk/domain-schemas/mark"
import { markColorClasses } from "@easter-review-desk/review-state/lib/mark-colors"

export function HtmlMarkPicture({ picture, color, onLoad }: {
  picture: MarkPicture
  color: MarkColor
  onLoad?: () => void
}) {
  const { t } = useTranslation("web")
  return (
    <div className="relative min-h-max min-w-0 overflow-hidden">
      <img src={picture.src} width={picture.width} height={picture.height}
        className="block h-auto w-full" alt={t("editors.html.markedPage")} onLoad={onLoad} />
      {picture.w > 0 && picture.h > 0 && (
        <div aria-hidden="true"
          className={cn("pointer-events-none absolute border-2", markColorClasses[color].border)}
          style={{ left: `${String(picture.x * 100)}%`, top: `${String(picture.y * 100)}%`,
            width: `${String(picture.w * 100)}%`, height: `${String(picture.h * 100)}%` }}
        />
      )}
    </div>
  )
}
