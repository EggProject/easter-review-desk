import { Schema } from "effect"
import { SnapshotResponse } from "@easter-review-desk-mcp/contract/http/reviews/responses"
import { htmlBundleEntry, snapshotResponse, startFixture, uploadBundle } from "../html-viewer/serve.ts"
import { fixtureAppTsx } from "./fixture-source.ts"
import { CART_VARIANTS, variantBundleFiles } from "./samples.ts"

const decodeSnapshotResponse = Schema.decodeUnknownSync(
  Schema.toCodecJson(SnapshotResponse)
)

async function uploadCartVariants(deskOrigin: string, htmlOrigin: string) {
  const meta = {
    sessionId: "s-w22",
    title: "Kosár oldal: hol legyen az összesítő",
    question: "Hol legyen az összesítő a kosár oldalon?",
    kind: "variants",
    issueKey: "SHOP-102",
    page: "Kosár",
    tags: ["kosár", "elrendezés", "összesítő"],
    options: CART_VARIANTS.map((variant) => ({
      id: variant.id,
      label: variant.label,
      description: variant.description,
      recommended: variant.recommended,
      bundle: {
        flavor: "mockup",
        widths: [390, 768, 1280],
        states: [
          {
            folder: variant.id,
            entry: "index.html",
            label: variant.label,
          },
        ],
      },
    })),
    markers: [
      {
        n: 1,
        author: "agent",
        optionId: "a",
        width: 1280,
        anchor: {
          selector: "#summary",
          text: "Összesen 17 970 Ft Tovább a pénztárhoz",
        },
        note: "Nézd meg az összesítő helyét a terméklista jobb oldalán.",
        x: 0,
        y: 0,
        w: 1,
        h: 1,
      },
    ],
  }

  const uploadResult = await uploadBundle(
    deskOrigin, "cart-variants", CART_VARIANTS.flatMap(variantBundleFiles), meta
  )
  const reviewPath = encodeURIComponent(uploadResult.reviewId)
  const reviewResponse = await fetch(
    new URL(`/api/reviews/${reviewPath}`, deskOrigin)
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
    new URL(`/api/reviews/${encodeURIComponent(reviewId)}`, deskOrigin)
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
  fixtureAppTsx(),
  "Review Desk HTML Variants Fixture",
  async (desk, htmlOrigin) => {
    const { reviewId, entries } = await uploadCartVariants(desk, htmlOrigin)
    return {
      events: async (request) => snapshotResponse(await liveSnapshot(desk, reviewId), request.signal),
      config: () => Response.json({ htmlOrigin, reviewId, entries }),
      log: (viewer) => ({ desk, viewer, htmlOrigin, reviewId }),
    }
  }
)
