import { ExternalLink } from "lucide-react"
import { Button } from "@/components/ui/button"
import type { HtmlBundle } from "@easter-review-desk-mcp/contract/domain/media"
import { resolveBundleEntryUrl } from "./html-frame"

export function OpenInTabButton({
  bundle,
  label,
  htmlOrigin,
}: {
  bundle: HtmlBundle
  label: string
  htmlOrigin?: string
}) {
  const src = resolveBundleEntryUrl(bundle, htmlOrigin)

  return (
    <Button
      variant="outline"
      aria-label={`${label} megnyitása új fülön`}
      disabled={src === undefined}
      onClick={() => {
        if (src !== undefined) {
          window.open(src, "_blank", "noopener")
        }
      }}
    >
      <ExternalLink data-icon="inline-start" />
      Új fülön
    </Button>
  )
}
