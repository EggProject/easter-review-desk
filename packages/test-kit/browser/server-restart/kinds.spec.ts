import { SnapshotResponse } from "@easter-review-desk-mcp/contract/http/reviews/responses"
import { expect, test, type Page } from "@playwright/test"
import { Schema } from "effect"
import { uploadReview } from "../app-routes/api.ts"
import { expectCleanViewer, openReviewFromInbox } from "../app-routes/reads.ts"
import { prototypeUploads, type prototypeIds } from "./prototype.ts"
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

test("opens all nine saved prototype reviews by address and from the queue", async ({ page }) => {
  await withServer(async (origin) => {
    await page.emulateMedia({ colorScheme: "light" })
    const saved = []
    for (const { prototypeId, meta, files } of await prototypeUploads()) {
      const { reviewId, round } = await uploadReview(origin, meta, files)
      expect(round).toBe(1)
      const response = await fetch(`${origin}/api/reviews/${encodeURIComponent(reviewId)}`)
      expect(response.status).toBe(200)
      const snapshot = decodeSnapshot(await response.json())
      expect(snapshot).toMatchObject({ id: reviewId, kind: meta.kind, title: meta.title, status: "waiting-user" })
      saved.push({ prototypeId, id: reviewId, title: meta.title })
    }
    expect(new Set(saved.map(({ id }) => id)).size).toBe(9)
    expect(new Set(saved.map(({ title }) => title)).size).toBe(9)
    for (const { prototypeId, id, title } of saved) {
      const address = `${origin}/?review=${encodeURIComponent(id)}`
      await page.goto(address)
      await expect(page).toHaveURL(address)
      await expectViewer(page, prototypeId, title)
      console.log(`${prototypeId} ${id} direct`)
      await page.goto(origin)
      await openReviewFromInbox(page, id)
      await expectViewer(page, prototypeId, title)
      console.log(`${prototypeId} ${id} queue`)
    }
  })
})
