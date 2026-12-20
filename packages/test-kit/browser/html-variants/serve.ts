import { reviewsRoutes } from "@easter-review-desk-mcp/contract/http/reviews/group"
import { Schema } from "effect"
import { SnapshotResponse } from "@easter-review-desk-mcp/contract/http/reviews/responses"
import { htmlBundleEntry, snapshotResponse, uploadBundle } from "../html-viewer/serve.ts"
import { startFixture } from "../../scripts/browser/viewer.ts"
import { CART_VARIANTS, cartVariantsMeta, variantBundleFiles } from "./samples.ts"

const decodeSnapshotResponse = Schema.decodeUnknownSync(
  Schema.toCodecJson(SnapshotResponse)
)

async function uploadCartVariants(deskOrigin: string, htmlOrigin: string) {
  const uploadResult = await uploadBundle(
    deskOrigin, "cart-variants", CART_VARIANTS.flatMap(variantBundleFiles), cartVariantsMeta
  )
  const reviewPath = encodeURIComponent(uploadResult.reviewId)
  const reviewResponse = await fetch(
    new URL(reviewsRoutes.snapshot.replace(":reviewId", reviewPath), deskOrigin)
  )
  const rawReview: unknown = reviewResponse.ok
    ? await reviewResponse.json()
    : undefined
  if (!reviewResponse.ok) {
    throw new Error(
      `Invalid variants snapshot: ${String(reviewResponse.status)}`
    )
  }
  const review = decodeSnapshotResponse(rawReview)
  if (
    review.kind !== "variants" ||
    review.options.length !== CART_VARIANTS.length
  ) {
    throw new Error(
      `Invalid variants snapshot: ${String(reviewResponse.status)}`
    )
  }

  const entries: Record<string, { path: string; url: string }> = {}
  for (const variant of CART_VARIANTS) {
    const option = review.options.find((item) => item.id === variant.id)
    if (!option?.bundle) {
      throw new Error(`Missing projected option ${variant.id}`)
    }
    entries[variant.id] = htmlBundleEntry(
      htmlOrigin, reviewPath, uploadResult.round, `${variant.id}/${option.bundle.entry}`
    )
  }

  return { reviewId: uploadResult.reviewId, entries }
}

async function liveSnapshot(deskOrigin: string, reviewId: string) {
  const response = await fetch(
    new URL(reviewsRoutes.snapshot.replace(":reviewId", encodeURIComponent(reviewId)), deskOrigin)
  )
  if (!response.ok) {
    throw new Error(`Failed to fetch review ${reviewId}: ${String(response.status)}`)
  }
  const rawReview: unknown = await response.json()
  const { decision, ...review } = decodeSnapshotResponse(rawReview)
  return {
    reviews: [review],
    decisions: decision ? [decision] : [],
    submissions: [],
    sessions: [{ id: "s-w22", folder: "" }],
    issues: [{ key: "SHOP-102", title: "Kosár" }],
  }
}

await startFixture(
  "html-variants",
  async (desk, htmlOrigin) => {
    const { reviewId, entries } = await uploadCartVariants(desk, htmlOrigin)
    return {
      events: async (request) => snapshotResponse(await liveSnapshot(desk, reviewId), request.signal),
      config: () => Response.json({ htmlOrigin, reviewId, entries }),
      log: (viewer) => ({ desk, viewer, htmlOrigin, reviewId }),
    }
  }
)
