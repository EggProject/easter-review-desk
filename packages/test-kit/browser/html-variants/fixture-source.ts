import { fixtureAppSource } from "../html-viewer/fixture-source.ts"

export function fixtureAppTsx(): string {
  return fixtureAppSource(`import type { VariantHtmlEntries } from "@/components/review/html/variant-html"
import { ReviewFrame } from "@/components/review/review-frame"
import { ReviewSidePanel } from "@/components/review/review-side-panel"
import { VariantsViewer } from "@/components/review/variants/variants-viewer"

interface FixtureConfig {
  readonly htmlOrigin: string
  readonly reviewId: string
  readonly entries: VariantHtmlEntries
}

function isEntries(value: unknown): value is VariantHtmlEntries {
  if (!Predicate.isObject(value)) return false
  return Object.values(value).every(isFixtureEntry)
}

function isFixtureConfig(value: unknown): value is FixtureConfig {
  return (
    Predicate.isObject(value) &&
    typeof value.htmlOrigin === "string" &&
    typeof value.reviewId === "string" &&
    isEntries(value.entries)
  )
}

function entriesForMode(
  configured: VariantHtmlEntries,
  mode: string | null
): VariantHtmlEntries {
  if (mode !== "invalid") return configured
  const first = configured.a
  if (!first) return configured
  return {
    ...configured,
    a: { path: first.path, url: "blob:https://example.invalid/not-allowed" },
  }
}

const inboxTitle = "Változatok"
const invalidConfigMessage = "Invalid HTML variants fixture config"

function inboxLabel(review: FixtureReview) {
  return review.title
}

function reviewContent(review: FixtureReview | undefined, config: FixtureConfig) {
  if (review?.kind !== "variants") return undefined
  const entryMode = new URLSearchParams(window.location.search).get("entry")
  return (
    <ReviewFrame key={review.id} review={review} panel={<ReviewSidePanel review={review} />}>
      <VariantsViewer
        key={review.id}
        review={review}
        htmlOrigin={config.htmlOrigin}
        entries={entriesForMode(config.entries, entryMode)}
      />
    </ReviewFrame>
  )
}
`)
}
