import { rm } from "node:fs/promises"
import { expect, test as base, type Page } from "@playwright/test"
import { uploadReview, postComment, postDecision, submitSample } from "./api.ts"
import { buildAppBundle } from "./bundle.ts"
import { png, pairItem, textItem } from "./fixtures.ts"
import {
  capture,
  expectCleanViewer,
  expectScreen,
  INBOX_SECTION,
  openDeskPage,
  readActiveMenuLabels,
  readMenuLabels,
  waitForDecisionRows,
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

async function openPage(page: Page, url: string): Promise<void> {
  await openDeskPage(page, url)
}

test("serves the built app at the root and shows the waiting queue", async ({ deskUrl, page, request }) => {
  const root = await request.get(deskUrl)
  expect(root.status()).toBe(200)
  const html = await root.text()
  const script = /<script type="module"[^>]+src="(\/assets\/[^"]+\.js)"/u.exec(html)?.[1]
  expect(script, "compiled script reference in index.html").toBeDefined()
  if (script !== undefined) {
    const asset = await request.get(`${deskUrl}${script}`)
    expect(asset.status()).toBe(200)
    expect(asset.headers()["content-type"]).toContain("javascript")
  }
  const pair = await pairItem({ title: "Várakozó képpár", question: "Rendben van a képpár?" })
  const { meta } = textItem({ title: "Várakozó szöveg", question: "Elfogadod a szöveget?" })
  const { reviewId: pairId } = await uploadReview(deskUrl, pair.meta, pair.files, "2026-12-11T19:00:00.000Z")
  const { reviewId } = await uploadReview(deskUrl, meta, [], "2026-12-11T19:01:00.000Z")
  await openPage(page, `${deskUrl}/`)
  await expectScreen(page, "Várakozók")
  await expect(page.locator(INBOX_SECTION)).toBeVisible()
  await waitForInboxRows(page, [pairId, reviewId])
  expect(await readActiveMenuLabels(page)).toEqual(["Várakozók"])
  await capture(page, "app-inbox.png")
})

test("opens a saved text item from its direct review address", async ({ deskUrl, page }) => {
  const item = textItem({
    title: "A szállítási díj szövege",
    question: "A díjak szövege egyértelmű?",
    before: { label: "Előtte", text: "A szállítási díj 990 Ft." },
    after: { label: "Utána", text: "A szállítási díj 1 290 Ft." },
  })
  const { reviewId } = await uploadReview(deskUrl, item.meta, item.files, "2026-12-11T19:00:00.000Z")
  await openPage(page, `${deskUrl}/?review=${encodeURIComponent(reviewId)}`)
  await expectCleanViewer(page, "A szállítási díj szövege")
  await expectScreen(page, "A szállítási díj szövege")
  await expect(page.getByTestId("text-columns")).toBeVisible()
  const columns = page.getByTestId("text-columns")
  await expect(columns.getByText("Előtte", { exact: true })).toBeVisible()
  await expect(columns.getByText("Utána", { exact: true })).toBeVisible()
  await expect(columns).toContainText("A szállítási díj 990 Ft.")
  await expect(columns).toContainText("A szállítási díj 1 290 Ft.")
  await capture(page, "app-review.png")
})

test("falls back to the waiting queue for an unknown review identifier", async ({ deskUrl, page }) => {
  await openPage(page, `${deskUrl}/?review=missing-review-id`)
  await expectScreen(page, "Várakozók")
  await expect(page.locator(INBOX_SECTION)).toBeVisible()
})

test("falls back to the waiting queue for an unknown screen value", async ({ deskUrl, page }) => {
  await openPage(page, `${deskUrl}/?screen=unknown-screen`)
  await expectScreen(page, "Várakozók")
  await expect(page.locator(INBOX_SECTION)).toBeVisible()
})

test("opens the decisions and submissions screens from addresses and sidebar entries with active menu state", async ({
  deskUrl,
  page,
}) => {
  const decisionItem = textItem({ title: "Döntésnapló minta", question: "Rendben van a döntésnapló?" })
  const { reviewId: decisionReviewId } = await uploadReview(
    deskUrl,
    decisionItem.meta,
    decisionItem.files,
    "2026-12-11T19:00:00.000Z"
  )
  const savedDecision = await postDecision(
    deskUrl,
    decisionReviewId,
    { outcome: "rejected", note: "A döntésnapló sora valódi írásból." },
    "2026-12-11T19:10:00.000Z"
  )
  const firstPicture = await png(390, 101)
  const secondPicture = await png(390, 111)
  const pictureSource = (bytes: Uint8Array) => `data:image/png;base64,${Buffer.from(bytes).toString("base64")}`
  await submitSample(deskUrl, {
    pageUrl: "https://shop.example/kosar",
    pageTitle: "Kosár",
    marks: [{
      picture: { src: pictureSource(firstPicture), width: 390, height: 234, x: 0, y: 0, w: 1, h: 1 },
      note: "A termék ára nehezen olvasható.",
    }],
  }, "2026-12-11T19:20:00.000Z")
  await submitSample(deskUrl, {
    pageUrl: "https://shop.example/termekek",
    pageTitle: "Termékek",
    marks: [{
      picture: { src: pictureSource(secondPicture), width: 390, height: 234, x: 0, y: 0, w: 1, h: 1 },
      note: "A termékkártyán túl kicsi az ár.",
    }],
    issueKey: "SHOP-101",
    sessionId: "s-coord",
  }, "2026-12-11T19:30:00.000Z")
  await openPage(page, `${deskUrl}/?screen=decisions`)
  await expectScreen(page, "Döntések")
  await expect(page.getByRole("region", { name: "Döntések" })).toBeVisible()
  await waitForDecisionRows(page, [savedDecision.id])
  expect(await readMenuLabels(page)).toEqual(expect.arrayContaining(["Várakozók", "Döntések", "Beküldések"]))
  expect(await readActiveMenuLabels(page)).toEqual(["Döntések"])
  await capture(page, "app-decisions.png")

  await openPage(page, `${deskUrl}/?screen=submissions`)
  await expectScreen(page, "Beküldések")
  await expect(page.getByRole("region", { name: "Beküldések" })).toBeVisible()
  expect(await readActiveMenuLabels(page)).toEqual(["Beküldések"])
  await capture(page, "app-submissions.png")

  await openPage(page, `${deskUrl}/`)
  await expectScreen(page, "Várakozók")
  for (const [label, title, region] of [
    ["Döntések", "Döntések", "Döntések"],
    ["Beküldések", "Beküldések", "Beküldések"],
    ["Várakozók", "Várakozók", "Várakozók"],
  ] as const) {
    await page.getByRole("button", { name: label, exact: true }).click()
    await expectScreen(page, title)
    await expect(page.getByRole("region", { name: region })).toBeVisible()
    expect(await readActiveMenuLabels(page)).toEqual([label])
  }
})

test("shows a comment written through the real API on the same item after reloading its address", async ({
  deskUrl,
  page,
}) => {
  const text = "Ellenőrizd a fejlécet a teljes szélességen."
  const { meta } = textItem({ title: "Megjegyzéses tétel", question: "Rendben van a fejléc?" })
  const { reviewId } = await uploadReview(deskUrl, meta, [], "2026-12-11T19:00:00.000Z")
  const address = `${deskUrl}/?review=${encodeURIComponent(reviewId)}`
  await openPage(page, address)
  await expectCleanViewer(page, "Megjegyzéses tétel")
  await expectScreen(page, "Megjegyzéses tétel")
  await postComment(deskUrl, reviewId, text, "2026-12-11T19:05:00.000Z")
  await page.reload()
  await expectCleanViewer(page, "Megjegyzéses tétel")
  await expectScreen(page, "Megjegyzéses tétel")
  expect(new URL(page.url()).searchParams.get("review")).toBe(reviewId)
  await page.getByRole("tab", { name: /^Megjegyzések/ }).click()
  const comments = page.getByRole("tabpanel", { name: /^Megjegyzések/ })
  await expect(comments.getByText(text, { exact: true })).toBeVisible()
})
