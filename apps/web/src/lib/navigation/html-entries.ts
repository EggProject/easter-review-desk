import type { HtmlBundle } from "@easter-review-desk-mcp/contract/domain/media"
import type { VariantHtmlEntries, VariantHtmlEntry } from "@/components/review/html/variant-html"
import type { VariantsReview } from "@/components/review/variants/variants-review"
import type { HtmlPaneEntries, HtmlReview } from "@/screens/review-html"

const mediaPrefix = "/api/media/"

export function htmlOrigin(page: Pick<ParentNode, "querySelector">, location: Pick<Location, "origin">): string {
  return page.querySelector<HTMLMetaElement>('meta[name="review-desk-html-origin"]')?.content ?? location.origin
}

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

function buildEntries<Id extends string>(
  review: Pick<HtmlReview, "id" | "rounds">,
  origin: string,
  items: readonly { readonly id: Id; readonly bundle?: HtmlBundle | undefined }[]
): Partial<Record<Id, VariantHtmlEntry>> {
  const round = review.rounds.at(-1)?.n
  const entries: Partial<Record<Id, VariantHtmlEntry>> = {}
  Object.setPrototypeOf(entries, null)
  if (round === undefined) return entries
  for (const item of items) {
    if (item.bundle === undefined || !Object.hasOwn(item.bundle.files, item.bundle.entry)) continue
    const path = storedPath(item.bundle.files[item.bundle.entry])
    if (path === undefined) continue
    const encoded = path.split("/").map(encodeURIComponent).join("/")
    entries[item.id] = {
      path,
      url: new URL(
        `/html/${encodeURIComponent(review.id)}/${String(round)}/${encoded}`,
        origin
      ).href,
    }
  }
  return entries
}

export function htmlPaneEntries(review: HtmlReview, origin: string): HtmlPaneEntries {
  return buildEntries(review, origin, review.panes)
}

export function variantHtmlEntries(review: VariantsReview, origin: string): VariantHtmlEntries {
  return buildEntries(review, origin, review.options)
}
