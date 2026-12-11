import { ExternalLink } from "lucide-react"
import { Button } from "@/components/ui/button"
import { bundleDocument } from "@/lib/html-view"
import type { HtmlBundle } from "@/lib/types"

export function OpenInTabButton({ bundle }: { bundle: HtmlBundle }) {
  function openTab() {
    const blob = new Blob([bundleDocument(bundle)], {
      type: "text/html;charset=utf-8",
    })
    const url = URL.createObjectURL(blob)
    // SHORTCUT: a blob URL stands in for the address the real desk serves the files at; it is never revoked, because the tab that opens needs it.
    window.open(url, "_blank", "noopener")
  }
  return (
    <Button variant="outline" onClick={openTab}>
      <ExternalLink data-icon="inline-start" />
      Új fülön
    </Button>
  )
}
