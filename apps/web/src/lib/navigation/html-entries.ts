import type { HtmlPane } from "@easter-review-desk-mcp/contract/domain/media"
import type { HtmlPaneEntries, HtmlReview } from "@/screens/review-html"

const mediaPrefix = "/api/media/"

function storedPath(mediaUrl: string | undefined): string | undefined {
  if (mediaUrl === undefined || !mediaUrl.startsWith(mediaPrefix)) return undefined
  let name: string
  try {
    name = decodeURIComponent(mediaUrl.slice(mediaPrefix.length))
  } catch {
    return undefined
  }
  const slash = name.indexOf("/")
  return slash === -1 ? undefined : name.slice(slash + 1)
}

export function htmlPaneEntries(review: HtmlReview, origin: string): HtmlPaneEntries {
  const round = review.rounds.at(-1)?.n
  if (round === undefined) return {}
  const entries: Partial<Record<HtmlPane["id"], { readonly path: string; readonly url: string }>> = {}
  for (const pane of review.panes) {
    const path = storedPath(pane.bundle.files[pane.bundle.entry])
    if (path === undefined) continue
    const encoded = path.split("/").map(encodeURIComponent).join("/")
    entries[pane.id] = {
      path,
      url: new URL(
        `/html/${encodeURIComponent(review.id)}/${String(round)}/${encoded}`,
        origin
      ).href,
    }
  }
  return entries
}
