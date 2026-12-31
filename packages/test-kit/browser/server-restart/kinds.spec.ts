import { authenticate, deskFetch } from "@easter-review-desk/browser-harness/browser/login"
import { config as common } from "@easter-review-desk/browser-harness/config"
import { SnapshotResponse } from "@easter-review-desk/http-contract/reviews/responses"
import { expect, type Page } from "@playwright/test"
import { test as base } from "@easter-review-desk/browser-harness/browser/pinned-theme"
import { Schema } from "effect"
import { uploadReview } from "@easter-review-desk/test-fixtures/browser/app-routes/api"
import { expectCleanViewer, openReviewFromInbox } from "../app-routes/reads.ts"
import { prototypeUploads, prototypeIds } from "@easter-review-desk/test-fixtures/browser/server-restart/prototype"
import { withServer } from "./server.ts"

type PrototypeId = (typeof prototypeIds)[number]
const decodeSnapshot = Schema.decodeUnknownSync(SnapshotResponse)

const controls = {
  "r-price": ["Szélesség", "Nézet"],
  "r-checkout1": ["Szélesség", "Nézet"],
  "r-cart": ["Szélesség", "Nézet"],
  "r-menu": ["Jelölés rajzolása"],
  "r-carousel": ["Nagyítás"],
  "r-shipping-text": ["Egyben", "Egymás mellett"],
  "r-skeleton-video": ["Felvétel lejátszása"],
  "r-admin-batch": ["Rendben", "Változtatni"],
  "r-cart-html": ["Új fülön"],
} satisfies Record<PrototypeId, readonly string[]>

const buttonNames = new Map<string, RegExp>([
  ["Nagyítás", /nagyítása$/u],
  ["Új fülön", /megnyitása új fülön$/u],
  ["Rendben", /^Rendben(?: A)?$/u],
  ["Változtatni", /^Változtatni(?: X)?$/u],
])

async function expectViewer(page: Page, prototypeId: PrototypeId, title: string) {
  await expectCleanViewer(page, title)
  for (const label of controls[prototypeId]) {
    const control = label === "Szélesség" || label === "Nézet"
      ? page.getByRole("group", { name: label, exact: true })
      : label === "Felvétel lejátszása"
        ? page.locator('[data-slot="media-player"]').and(page.locator(`[aria-label="${label}"]`))
        : page.getByRole("button", { name: buttonNames.get(label) ?? label, exact: true })
    await expect(control.first()).toBeVisible()
    if (buttonNames.has(label)) await expect(control.first()).toContainText(label)
  }
}

interface SavedDesk {
  readonly origin: string
  readonly reviews: ReadonlyMap<PrototypeId, { readonly id: string, readonly title: string }>
}

// Populate the complete queue once per worker. Each read-only case has its own browser context.
const test = base.extend<object, { savedDesk: SavedDesk }>({
  savedDesk: [async ({}, use) => {
    await withServer(async (origin) => {
      const reviews = new Map<PrototypeId, { id: string, title: string }>()
      for (const { prototypeId, meta, files } of await prototypeUploads()) {
        const { reviewId: id, round } = await uploadReview(origin, meta, files)
        expect(round).toBe(1)
        const response = await deskFetch(`${origin}/api/reviews/${encodeURIComponent(id)}`)
        expect(response.status).toBe(200)
        expect(decodeSnapshot(await response.json())).toMatchObject({
          id, kind: meta.kind, title: meta.title, status: "waiting-user",
        })
        reviews.set(prototypeId, { id, title: meta.title })
      }
      const saved = [...reviews.values()]
      expect(new Set(saved.map(({ id }) => id)).size).toBe(prototypeIds.length)
      expect(new Set(saved.map(({ title }) => title)).size).toBe(prototypeIds.length)
      await use({ origin, reviews })
    })
  }, { scope: "worker" }],
})

for (const prototypeId of prototypeIds) {
  test(`opens ${prototypeId} by address and from the complete saved queue`, async ({ page, savedDesk }) => {
    const review = savedDesk.reviews.get(prototypeId)
    if (!review) throw new Error(`Missing saved review for ${prototypeId}`)
    await page.emulateMedia({ colorScheme: common.rendering.colorScheme })
    const address = `${savedDesk.origin}/?review=${encodeURIComponent(review.id)}`
    await authenticate(page.context(), savedDesk.origin)
    await page.goto(address)
    await expect(page).toHaveURL(address)
    await expectViewer(page, prototypeId, review.title)
    await page.goto(savedDesk.origin)
    await openReviewFromInbox(page, review.id)
    await expectViewer(page, prototypeId, review.title)
  })
}
