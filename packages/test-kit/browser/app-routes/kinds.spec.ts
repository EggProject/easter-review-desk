import { rm } from "node:fs/promises"
import { expect, test as base, type Page } from "@playwright/test"
import { decodeSavedDecision, readDeskReviews, sha256, uploadReview } from "./api.ts"
import { buildAppBundle } from "./bundle.ts"
import { batchItem, nineKindFixtures, type FixtureItem } from "./fixtures.ts"
import {
  expectCleanViewer,
  expectFrameReady,
  expectScreen,
  imageHash,
  clickMenuLabel,
  openDeskPage,
  openReviewFromInbox,
  waitForImages,
  waitForInboxRows,
} from "./reads.ts"
import { startDeskServer } from "./server.ts"

let bundle = ""

const test = base.extend<{ deskUrl: string }>({
  deskUrl: async ({}, use) => {
    const server = await startDeskServer(bundle)
    try {
      await use(server.url)
    } finally {
      await server.stop()
    }
  },
})

test.beforeAll(async () => {
  bundle = await buildAppBundle()
})

test.afterAll(async () => {
  if (bundle !== "") await rm(bundle, { recursive: true, force: true })
})

function fileBytes(item: FixtureItem, name: string): Uint8Array {
  const entry = item.files.find((candidate) => candidate.name === name)
  if (entry === undefined) throw new Error(`missing fixture file: ${name}`)
  return entry.bytes
}

async function expectFixtureViewer(page: Page, name: string, title: string, item: FixtureItem): Promise<void> {
  await expectCleanViewer(page, title)
  switch (name) {
    case "before-after":
    case "spec-vs-result":
    case "reference-vs-ours": {
      await expect(page.getByTestId("image-viewer")).toBeVisible()
      await expect(page.getByRole("group", { name: "Nézet", exact: true })).toBeVisible()
      await waitForImages(page, '[data-testid="image-shot"]', 2)
      const images = page.locator('[data-testid="image-shot"]')
      expect(await imageHash(images.nth(0))).toBe(sha256(fileBytes(item, "elotte.png")))
      expect(await imageHash(images.nth(1))).toBe(sha256(fileBytes(item, "utana.png")))
      for (const side of item.meta.sides ?? []) {
        await expect(page.getByText(side.label, { exact: true }).first()).toBeVisible()
      }
      return
    }
    case "single": {
      await expect(page.getByTestId("image-viewer")).toBeVisible()
      await expect(page.getByRole("group", { name: "Méret", exact: true })).toBeVisible()
      await waitForImages(page, '[data-testid="image-shot"]', 1)
      expect(await imageHash(page.locator('[data-testid="image-shot"]'))).toBe(sha256(fileBytes(item, "mobil.png")))
      return
    }
    case "variants": {
      for (const card of ["Mostani állapot", "Alsó nyilak", "Cím melletti nyilak"]) {
        await expect(page.locator('[data-slot="card-title"]', { hasText: card }).first()).toBeVisible()
      }
      await waitForImages(page, 'img[alt="Mostani állapot"]', 1)
      await waitForImages(page, 'img[alt="Alsó nyilak"]', 1)
      await waitForImages(page, 'img[alt="Cím melletti nyilak"]', 1)
      expect(await imageHash(page.locator('img[alt="Mostani állapot"]'))).toBe(sha256(fileBytes(item, "current.png")))
      expect(await imageHash(page.locator('img[alt="Alsó nyilak"]'))).toBe(sha256(fileBytes(item, "option-a.png")))
      expect(await imageHash(page.locator('img[alt="Cím melletti nyilak"]'))).toBe(sha256(fileBytes(item, "option-b.png")))
      return
    }
    case "text": {
      const columns = page.getByTestId("text-columns")
      await expect(columns).toBeVisible()
      await expect(columns.getByText("Előtte", { exact: true })).toBeVisible()
      await expect(columns.getByText("Utána", { exact: true })).toBeVisible()
      await expect(columns).toContainText("A szállítási díj 990 Ft.")
      await expect(columns).toContainText("A szállítási díj 1 290 Ft.")
      return
    }
    case "video": {
      const player = page.locator('[data-slot="media-player"][aria-label="Felvétel lejátszása"]')
      await expect(player).toBeVisible()
      const video = player.locator("video")
      await expect(video).toBeVisible()
      await expect.poll(() => video.evaluate((element: HTMLVideoElement) => element.readyState)).toBeGreaterThanOrEqual(1)
      const src = await video.evaluate((element: HTMLVideoElement) => element.currentSrc)
      expect(src).toContain("/api/media/")
      const hash = await page.evaluate(async (url: string) => {
        const response = await fetch(url)
        const bytes = await response.arrayBuffer()
        const digest = await crypto.subtle.digest("SHA-256", bytes)
        return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, "0")).join("")
      }, src)
      expect(hash).toBe(sha256(fileBytes(item, "recording.mp4")))
      await player.locator('[data-slot="media-player-play"]').click()
      await expect.poll(() => video.evaluate((element: HTMLVideoElement) => element.paused)).toBe(false)
      return
    }
    case "batch": {
      const list = page.locator("[data-batch-list]")
      const detail = page.locator("[data-batch-detail]")
      await expect(list).toBeVisible()
      await expect(detail).toBeVisible()
      await expect(list.locator("img")).toHaveCount(2)
      await expect(detail.getByRole("heading", { name: "Vezérlőpult · 390 px" })).toBeVisible()
      await waitForImages(page, '[data-batch-list] img', 2)
      const listImages = list.locator("img")
      expect(await imageHash(listImages.nth(0))).toBe(sha256(fileBytes(item, "f1.png")))
      expect(await imageHash(listImages.nth(1))).toBe(sha256(fileBytes(item, "f2.png")))
      await expect(detail.getByRole("button", { name: /Rendben/ })).toBeVisible()
      await expect(detail.getByRole("button", { name: /Változtatni/ })).toBeVisible()
      return
    }
    case "html": {
      await expect(page.getByTestId("html-viewer")).toBeVisible()
      const oldText = await expectFrameReady(page, "Régi")
      const newText = await expectFrameReady(page, "Új")
      expect(oldText).toContain("Rendelések régi")
      expect(newText).toContain("Rendelések új")
      const oldFrame = page.frameLocator('iframe[title="Régi"]')
      await oldFrame.locator("#action").click()
      await expect(oldFrame.locator("#count")).toHaveText("1")
      const newFrame = page.frameLocator('iframe[title="Új"]')
      await newFrame.locator("#action").click()
      await expect(newFrame.locator("#count")).toHaveText("1")
      return
    }
    default:
      throw new Error(`unknown fixture kind: ${name}`)
  }
}

test("opens all nine saved fixtures from the waiting queue and direct addresses with their own viewers", async ({
  deskUrl,
  page,
}) => {
  const fixtures = await nineKindFixtures()
  const uploaded: Array<{ readonly name: string; readonly title: string; readonly item: FixtureItem; readonly id: string }> = []
  for (const [index, fixture] of fixtures.entries()) {
    const { reviewId } = await uploadReview(
      deskUrl,
      fixture.item.meta,
      fixture.item.files,
      `2026-12-11T19:0${String(index)}:00.000Z`
    )
    uploaded.push({ name: fixture.name, title: fixture.title, item: fixture.item, id: reviewId })
  }
  const serverRows = await readDeskReviews(deskUrl)
  for (const entry of uploaded) {
    const row = serverRows.find((candidate) => candidate.id === entry.id)
    expect(row, `server read for ${entry.name}`).toBeDefined()
    expect(row?.title).toBe(entry.title)
    expect(row?.question).toBe(entry.item.meta.question)
  }
  const ids = uploaded.map((entry) => entry.id)
  await openDeskPage(page, `${deskUrl}/`)
  await expectScreen(page, "Várakozók")
  await waitForInboxRows(page, ids)

  for (const entry of uploaded) {
    await openReviewFromInbox(page, entry.id)
    await expectScreen(page, entry.title)
    await expectFixtureViewer(page, entry.name, entry.title, entry.item)

    await clickMenuLabel(page, "Várakozók")
    await expectScreen(page, "Várakozók")
    await waitForInboxRows(page, ids)

    await page.goto(`${deskUrl}/?review=${encodeURIComponent(entry.id)}`)
    await expectScreen(page, entry.title)
    await expectFixtureViewer(page, entry.name, entry.title, entry.item)
    await clickMenuLabel(page, "Várakozók")
    await expectScreen(page, "Várakozók")
    await waitForInboxRows(page, ids)
  }
})

test("opens a batch item from the waiting queue in the product batch screen and closes the series", async ({
  deskUrl,
  page,
}) => {
  const item = await batchItem({ title: "Sorozat bezárása", question: "Rendben vannak az admin oldalak?" })
  const { reviewId } = await uploadReview(deskUrl, item.meta, item.files, "2026-12-11T19:00:00.000Z")
  await openDeskPage(page, `${deskUrl}/`)
  await expectScreen(page, "Várakozók")
  await waitForInboxRows(page, [reviewId])
  await openReviewFromInbox(page, reviewId)
  await expectScreen(page, item.meta.title)
  await expectCleanViewer(page, item.meta.title)
  await expect(page.locator("[data-batch-list]")).toBeVisible()
  await expect(page.locator("[data-batch-detail]")).toBeVisible()
  await expect(page.getByText("2 kép vár átnézésre", { exact: true })).toBeVisible()

  await page.getByRole("button", { name: "A többi rendben", exact: true }).click()
  await expect(page.getByText("0 kép vár átnézésre", { exact: true })).toBeVisible()
  const finished = page.waitForResponse((response) => {
    const url = new URL(response.url())
    return response.request().method() === "POST" && /^\/api\/reviews\/[^/]+\/frames\/finish$/u.test(url.pathname)
  })
  await page.getByRole("button", { name: "Lezárás", exact: true }).click()
  const response = await finished
  const body = await response.text()
  expect(response.status(), body).toBe(200)
  expect(decodeSavedDecision(JSON.parse(body))).toMatchObject({ reviewId, outcome: "accepted" })
  await expectScreen(page, "Várakozók")
  await waitForInboxRows(page, [])
  const rows = await readDeskReviews(deskUrl)
  expect(rows.find((row) => row.id === reviewId)?.status).toBe("decided")
})
