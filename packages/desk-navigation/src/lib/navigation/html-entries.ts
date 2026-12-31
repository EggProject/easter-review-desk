import { bundlePath } from "@easter-review-desk/frame-messages/frame-messages"
import { mediaPrefix } from "@easter-review-desk/http-contract/media/group"
import type { HtmlBundle, HtmlPane } from "@easter-review-desk/domain-schemas/media"

export interface VariantHtmlEntry {
  readonly path: string
  readonly url: string
}

export type VariantHtmlEntries = Readonly<Partial<Record<string, VariantHtmlEntry>>>
export type HtmlPaneEntries = Readonly<Partial<Record<HtmlPane["id"], VariantHtmlEntry>>>

interface EntryReview {
  readonly id: string
  readonly rounds: readonly { readonly n: number }[]
}

interface EntryItem {
  readonly id: string
  readonly bundle?: Pick<HtmlBundle, "files" | "entry"> | undefined
}

export function htmlOrigin(page: { querySelector(selector: string): Element | { content: string } | null }, location: Pick<Location, "origin">): string {
  const meta = page.querySelector('meta[name="review-desk-html-origin"]')
  return meta && "content" in meta && typeof meta.content === "string" ? meta.content || location.origin : location.origin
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

function buildEntries(
  review: EntryReview,
  origin: string,
  items: readonly EntryItem[]
): Partial<Record<string, VariantHtmlEntry>> {
  const round = review.rounds.at(-1)?.n
  const entries: Partial<Record<string, VariantHtmlEntry>> = {}
  Object.setPrototypeOf(entries, null)
  if (round === undefined) return entries
  for (const item of items) {
    if (item.bundle === undefined || !Object.hasOwn(item.bundle.files, item.bundle.entry)) continue
    const path = storedPath(item.bundle.files[item.bundle.entry])
    if (path === undefined) continue
    entries[item.id] = {
      path,
      url: new URL(bundlePath(review.id, round, path), origin).href,
    }
  }
  return entries
}

export function htmlPaneEntries(review: EntryReview & { readonly panes: readonly EntryItem[] }, origin: string): HtmlPaneEntries {
  return buildEntries(review, origin, review.panes)
}

export function variantHtmlEntries(review: EntryReview & { readonly options: readonly EntryItem[] }, origin: string): VariantHtmlEntries {
  return buildEntries(review, origin, review.options)
}
