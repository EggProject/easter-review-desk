import { ExternalLink } from "lucide-react"
import { Button } from "@/components/ui/button"

export function OpenInTabButton({
  src,
  label,
}: {
  src: string | undefined
  label: string
}) {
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
