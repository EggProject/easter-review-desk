import { useTranslation } from "@easter-review-desk/i18n/runtime"

export function PixelWidth({ width }: { width: number }) {
  const { t } = useTranslation("web")
  // The number and its unit were separate text nodes in the approved controls.
  return t("editors.pixels", { width }).split(/(?= px$)/u)
}
