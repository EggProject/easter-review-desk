import { Badge } from "@/components/ui/badge"
import type { HtmlBundle } from "@easter-review-desk-mcp/contract/domain/media"

export function HtmlBadge({ bundle }: { bundle: HtmlBundle }) {
  return (
    <Badge>
      {bundle.flavor === "mockup" ? "HTML mockup" : "HTML prototípus"}
    </Badge>
  )
}
