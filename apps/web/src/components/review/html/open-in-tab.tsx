import { useTranslation } from "@easter-review-desk/i18n/runtime"
import { ExternalLink } from "lucide-react"
import { Button } from "@/components/ui/button"

export function OpenInTabButton({
  src,
  label,
}: {
  src: string | undefined
  label: string
}) {
  const { t } = useTranslation("web")
  return (
    <Button
      variant="outline"
      aria-label={t("editors.html.openLabel", { label })}
      disabled={src === undefined}
      onClick={() => {
        if (src !== undefined) {
          window.open(src, "_blank", "noopener")
        }
      }}
    >
      <ExternalLink data-icon="inline-start" />
      {t("editors.html.open")}
    </Button>
  )
}
