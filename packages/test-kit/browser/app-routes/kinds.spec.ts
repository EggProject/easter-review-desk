import { rendered, matches } from "@easter-review-desk/browser-harness/browser/rendered"
import { deskConditions } from "@easter-review-desk/browser-harness/config"
import { config as defaults } from "@easter-review-desk/browser-harness/config"
import { reviewsRoutes } from "@easter-review-desk/http-contract/reviews/group"
import { evidenceUrl, suite } from "./config.ts"
import { fileURLToPath } from "node:url"
import { expect, type Page } from "@playwright/test"
import { decodeSavedDecision, file, readDeskReviews, sha256, uploadFiles, uploadReview } from "@easter-review-desk/test-fixtures/browser/app-routes/api"
import { deskTest } from "./harness.ts"
import { batchItem, nineKindFixtures, type FixtureItem } from "./fixtures.ts"
import {
  capture,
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
const test = deskTest()
const evidenceFolder = fileURLToPath(evidenceUrl(suite.kindsEvidence))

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
      expect(await rendered(video, () => video.evaluate((element: HTMLVideoElement) => element.readyState), value => value >= 1)).toBeGreaterThanOrEqual(1)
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
      expect(await rendered(video, () => video.evaluate((element: HTMLVideoElement) => element.paused), matches(false))).toBe(false)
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

async function prepareViewers() {
  const fixtures = await nineKindFixtures()
  return Promise.all(fixtures.map(async (fixture) => ({
    ...fixture,
    upload: await uploadFiles(fixture.item.files),
  })))
}

const viewerTest = test.extend<object, { viewers: Awaited<ReturnType<typeof prepareViewers>> }>({
  viewers: [async ({}, use) => { await use(await prepareViewers()) }, { scope: "worker" }],
})

// Each viewer starts from the complete queue, including its eight siblings.
for (const kind of [
  "before-after", "spec-vs-result", "reference-vs-ours", "single", "variants", "text", "video", "batch", "html",
]) {
  viewerTest(`opens ${kind} among all nine saved fixtures from the waiting queue and direct address`, async ({ deskUrl, page, viewers }) => {
    const uploaded = []
    for (const [index, fixture] of viewers.entries()) {
      const { reviewId: id } = await uploadReview(deskUrl, fixture.item.meta, fixture.upload,
        `2026-12-11T19:0${String(index)}:00.000Z`)
      uploaded.push({ ...fixture, id })
    }

    const serverRows = await readDeskReviews(deskUrl)
    for (const saved of uploaded) {
      const row = serverRows.find(candidate => candidate.id === saved.id)
      expect(row, `server read for ${saved.name}`).toBeDefined()
      expect(row?.title).toBe(saved.title)
      expect(row?.question).toBe(saved.item.meta.question)
    }
    const ids = uploaded.map(saved => saved.id)
    const entry = uploaded.find(saved => saved.name === kind)
    if (!entry) throw new Error(`Missing viewer fixture ${kind}`)
    await openDeskPage(page, `${deskUrl}/`, deskConditions)
    await expectScreen(page, "Várakozók")
    await waitForInboxRows(page, ids)
    expect(await page.pageErrors({ filter: "since-navigation" })).toEqual([])

    await openReviewFromInbox(page, entry.id)
    await expectScreen(page, entry.title)
    await expectFixtureViewer(page, entry.name, entry.title, entry.item)

    await clickMenuLabel(page, "Várakozók")
    await expectScreen(page, "Várakozók")
    await waitForInboxRows(page, ids)

    await page.goto(`${deskUrl}/?review=${encodeURIComponent(entry.id)}`)
    await expectScreen(page, entry.title)
    await expectFixtureViewer(page, entry.name, entry.title, entry.item)
    expect(await page.pageErrors({ filter: "since-navigation" }), entry.name).toEqual([])
    await clickMenuLabel(page, "Várakozók")
    await expectScreen(page, "Várakozók")
    await waitForInboxRows(page, ids)
  })
}

test("opens three stored HTML variants and enlarges the selected document", async ({ deskUrl, page }) => {
  const encoder = new TextEncoder()
  const layouts = [
    { id: "a", label: "Layout A", folder: "first", heading: "Document A" },
    { id: "b", label: "Layout B", folder: "second", heading: "Document B" },
    { id: "c", label: "Layout C", folder: "third", heading: "Document C" },
  ] as const
  const { reviewId, round } = await uploadReview(
    deskUrl,
    {
      sessionId: "s-route-a",
      title: "HTML layout variants",
      question: "Which layout should we use?",
      kind: "variants",
      issueKey: "ROUTE-457",
      page: "Layout",
      tags: ["html"],
      options: layouts.map((layout) => ({
        id: layout.id,
        label: layout.label,
        description: `${layout.label} description`,
        recommended: layout.id === "a",
        bundle: {
          flavor: "mockup",
          widths: [390, 768, 1280],
          states: [{ folder: layout.folder, entry: "index.html", label: layout.label }],
        },
      })),
    },
    layouts.map((layout) =>
      file(
        `${layout.folder}/index.html`,
        encoder.encode(
          `<!doctype html><html lang="en"><meta charset="utf-8"><title>${layout.heading}</title><body><h1>${layout.heading}</h1><script>document.body.dataset.actionReady = "true"</script></body></html>`
        ),
        "text/html"
      )
    ),
    "2026-12-11T19:00:00.000Z"
  )
  const urlOf = (folder: string): string =>
    `${deskUrl}/html/${encodeURIComponent(reviewId)}/${String(round)}/${folder}/index.html`

  await openDeskPage(page, `${deskUrl}/?review=${encodeURIComponent(reviewId)}`, deskConditions)
  await expectScreen(page, "HTML layout variants")
  await expect(
    page.locator('[data-slot="card"] iframe'),
    "Three HTML variant cards must contain their own frames"
  ).toHaveCount(3)
  await expect(page.getByText("A HTML csomag belépési oldala nem érhető el", { exact: true })).toHaveCount(0)
  for (const layout of layouts) {
    const card = page.locator('[data-slot="card"]').filter({
      has: page.getByText(layout.label, { exact: true }),
    })
    await expect(card.locator(`iframe[title="${layout.label}"]`)).toHaveAttribute("src", urlOf(layout.folder))
    expect(await expectFrameReady(page, layout.label), layout.label).toContain(layout.heading)
  }
  await capture(page, "html-variants.png", defaults.scenarios.desktopWidth, evidenceFolder)

  await page.getByRole("button", { name: "Layout B nagyítása", exact: true }).click()
  const dialog = page.locator('[data-slot="dialog-content"]')
  const enlarged = dialog.locator('iframe[title="Layout B"]')
  await expect(dialog.locator("iframe")).toHaveCount(1)
  await expect(enlarged).toBeVisible()
  await expect(enlarged).toHaveAttribute("src", urlOf("second"))
  await expect(enlarged.contentFrame().locator("h1")).toHaveText("Document B")
  await capture(page, "html-variant-enlarged.png", defaults.scenarios.desktopWidth, evidenceFolder)
  expect(await page.pageErrors({ filter: "since-navigation" })).toEqual([])
})

test("opens a batch item from the waiting queue in the product batch screen and closes the series", async ({
  deskUrl,
  page,
}) => {
  const item = await batchItem({ title: "Sorozat bezárása", question: "Rendben vannak az admin oldalak?" })
  const { reviewId } = await uploadReview(deskUrl, item.meta, item.files, "2026-12-11T19:00:00.000Z")
  await openDeskPage(page, `${deskUrl}/`, deskConditions)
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
    return response.request().method() === "POST"
      && url.pathname === reviewsRoutes.finishBatch.replace(":reviewId", encodeURIComponent(reviewId))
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
