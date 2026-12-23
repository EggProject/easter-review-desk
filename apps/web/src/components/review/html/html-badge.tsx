import { useTranslation } from "@easter-review-desk/i18n/runtime"
import { Badge } from "@/components/ui/badge"
import type { HtmlBundle } from "@easter-review-desk/contract/domain/media"

export function HtmlBadge({ bundle }: { bundle: HtmlBundle }) {
  const { t } = useTranslation("web")
  return (
    <Badge>
      {bundle.flavor === "mockup" ? t("editors.html.mockup") : t("editors.html.prototype")}
    </Badge>
  )
}
