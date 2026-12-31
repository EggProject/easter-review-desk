import { errorText } from "@easter-review-desk/review-state/lib/feedback"
import { useTranslation } from "@easter-review-desk/i18n/runtime"
import { useEffect, useState } from "react"
import type { Shot } from "@easter-review-desk/domain-schemas/media"
import { toast } from "@/components/ui/toast"
import { readDecisionMedia } from "@easter-review-desk/review-state/components/decisions/decision-reads"

export function ArchivedThumbnail({ shot }: { shot: Shot }) {
  const { t } = useTranslation("web")
  const { src, width } = shot
  const svg = src.toLowerCase().endsWith(".svg")
  const [image, setImage] = useState<{ source: string; url: string }>()

  useEffect(() => {
    if (!svg) return
    // Archive media is served as bytes. Chrome needs the SVG MIME type to decode them.
    const controller = new AbortController()
    let url: string | undefined
    void readDecisionMedia(src, controller.signal).then((bytes) => {
      if (controller.signal.aborted) return
      url = URL.createObjectURL(new Blob([bytes], { type: "image/svg+xml" }))
      setImage({ source: src, url })
    }).catch((error: unknown) => {
      if (!controller.signal.aborted) {
        toast.add({ type: "error", title: errorText(error) })
      }
    })
    return () => {
      controller.abort()
      if (url !== undefined) URL.revokeObjectURL(url)
    }
  }, [src, svg])

  const imageSrc = svg ? (image?.source === src ? image.url : undefined) : src
  if (!imageSrc) return null
  return (
    <img
      src={imageSrc}
      alt={t("navigation.screenshot", { width })}
      className="w-full rounded-md"
    />
  )
}
