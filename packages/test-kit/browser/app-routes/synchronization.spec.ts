import { matches, rendered } from "@easter-review-desk/browser-harness/browser/rendered"
import { deskConditions } from "@easter-review-desk/browser-harness/config"
import { config as defaults } from "@easter-review-desk/browser-harness/config"
import { eventsRoutes } from "@easter-review-desk/http-contract/events/group"
import { reviewsRoutes } from "@easter-review-desk/http-contract/reviews/group"
import { evidenceUrl, suite } from "./config.ts"
import { fileURLToPath } from "node:url"
import { expect, type Page } from "@playwright/test"
import type { Marker } from "@easter-review-desk/domain-schemas/mark"
import {
  attemptDecision,
  readDeskReviews,
  setClock,
  uploadReview,
} from "@easter-review-desk/test-fixtures/browser/app-routes/api"
import { acceptOption, batchItem, pairItem, textItem } from "./fixtures.ts"
import { deskTest } from "./harness.ts"
import {
  capture,
  captureSynchronized,
  clickMenuLabel,
  expectCleanViewer,
  expectScreen,
  openBrowserPage,
  openDeskPage,
  openReviewFromInbox,
  openReviewFromPalette,
  readDecisionRows,
  reconnectAfterOffline,
  saveCommentThroughPanel,
  saveDecisionThroughPanel,
  waitForDecisionRows,
  waitForInboxRows,
} from "./reads.ts"

const test = deskTest()

function pairs(rows: Awaited<ReturnType<typeof readDecisionRows>>) {
  return rows.map(({ id, note }) => ({ id, note }))
}

async function expectCommentsTab(page: Page, title: string, comment: string): Promise<void> {
  await openReviewFromPalette(page, title)
  await page.getByRole("tab", { name: /^Megjegyzések/u }).click()
  await expect(
    page.getByRole("tabpanel", { name: /^Megjegyzések/u }).getByText(comment, { exact: true })
  ).toBeVisible()
}

for (const { scenario, reconnect } of [
  { scenario: "live comments and paired screenshots", reconnect: false },
  { scenario: "reconnect, reload and a refused change", reconnect: true },
]) {
  test(`keeps two Chrome contexts synchronized through real panel writes: ${scenario}`, async ({ browser, deskUrl }) => {
    const [first, second] = await Promise.all([
      openBrowserPage(browser, deskConditions), openBrowserPage(browser, deskConditions),
    ])
    try {
      const itemA = await pairItem({
        title: "Szinkron képpár",
        question: "Rendben van a képpár?",
        sessionId: "s-sync-a",
        issueKey: "SYNC-A",
        colors: [10, 30],
        choices: [acceptOption],
      })
      const itemB = textItem({
        title: "Szinkron szöveg",
        question: "Rendben van a szöveg?",
        sessionId: "s-sync-b",
        issueKey: "SYNC-B",
        choices: [acceptOption],
      })
      const pages = [first.page, second.page]
      await Promise.all(pages.map(async (page) => {
        await openDeskPage(page, `${deskUrl}/`, deskConditions)
        await expectScreen(page, "Várakozók")
      }))

      const uploadedA = await uploadReview(deskUrl, itemA.meta, itemA.files, "2026-12-11T19:00:00.000Z")
      const uploadedB = await uploadReview(deskUrl, itemB.meta, itemB.files, "2026-12-11T19:01:00.000Z")
      const serverRows = await readDeskReviews(deskUrl)
      expect(serverRows.filter(({ id }) => id === uploadedA.reviewId || id === uploadedB.reviewId).map(({ id, sessionId }) => ({ id, sessionId })).sort((left, right) => left.id.localeCompare(right.id))).toEqual([
        { id: uploadedA.reviewId, sessionId: "s-sync-a" },
        { id: uploadedB.reviewId, sessionId: "s-sync-b" },
      ].sort((left, right) => left.id.localeCompare(right.id)))
      const waitingIds = [uploadedA.reviewId, uploadedB.reviewId]
      await waitForInboxRows(first.page, waitingIds)
      await waitForInboxRows(second.page, waitingIds)

      const commentA = "A képpár megjegyzése az első ablakból."
      const noteA = "Az első ablak döntése."
      const commentB = "A szöveg megjegyzése a második ablakból."
      const noteB = "A második ablak döntése."

      await openReviewFromInbox(first.page, uploadedA.reviewId)
      await expectScreen(first.page, itemA.meta.title)
      await saveCommentThroughPanel(first.page, commentA)
      await first.page.getByRole("tab", { name: "Döntés", exact: true }).click()
      await setClock(deskUrl, "2026-12-11T20:31:00.000Z")
      const decisionA = await saveDecisionThroughPanel(first.page, {
        option: "Rendben van",
        note: noteA,
        button: "Elfogadom",
      })
      expect(decisionA).toMatchObject({ reviewId: uploadedA.reviewId, outcome: "accepted", optionLabel: "Rendben van", note: noteA })

      await waitForInboxRows(second.page, [uploadedB.reviewId])
      await openReviewFromInbox(second.page, uploadedB.reviewId)
      await expectScreen(second.page, itemB.meta.title)
      await saveCommentThroughPanel(second.page, commentB)
      await second.page.getByRole("tab", { name: "Döntés", exact: true }).click()
      await setClock(deskUrl, "2026-12-11T20:32:00.000Z")
      const decisionB = await saveDecisionThroughPanel(second.page, {
        option: "Rendben van",
        note: noteB,
        button: "Elfogadom változtatással",
      })
      expect(decisionB).toMatchObject({
        reviewId: uploadedB.reviewId,
        outcome: "accepted-with-changes",
        optionLabel: "Rendben van",
        note: noteB,
      })

      await Promise.all(pages.map(async (page) => {
        await clickMenuLabel(page, "Döntések")
        await expectScreen(page, "Döntések")
        const rows = await waitForDecisionRows(page, [decisionB.id, decisionA.id])
        expect(pairs(rows)).toEqual([
          { id: decisionB.id, note: noteB },
          { id: decisionA.id, note: noteA },
        ])
        expect(rows[0]).toMatchObject({
          outcome: "Elfogadva változtatással",
          option: "Rendben van",
          reviewTitle: itemB.meta.title,
        })
        expect(rows[1]).toMatchObject({
          outcome: "Elfogadva",
          option: "Rendben van",
          reviewTitle: itemA.meta.title,
        })
      }))
      if (!reconnect) {
        await Promise.all(pages.map(async (page) => {
          await expectCommentsTab(page, itemA.meta.title, commentA)
          await expectCommentsTab(page, itemB.meta.title, commentB)
          await clickMenuLabel(page, "Döntések")
          await expectScreen(page, "Döntések")
          await waitForDecisionRows(page, [decisionB.id, decisionA.id])
        }))
        await captureSynchronized(first.page, second.page, "synchronized-app-screens.png", deskConditions, fileURLToPath(evidenceUrl(suite.deskEvidence)))
        return
      }

      await reconnectAfterOffline(second.page, second.context)
      await Promise.all(pages.map(async (page) => {
        const rows = await waitForDecisionRows(page, [decisionB.id, decisionA.id])
        expect(rows[0]?.outcome).toBe("Elfogadva változtatással")
        expect(rows[1]?.outcome).toBe("Elfogadva")
      }))

      await second.page.reload()
      await expectScreen(second.page, "Várakozók")
      await clickMenuLabel(second.page, "Döntések")
      await expectScreen(second.page, "Döntések")
      await waitForDecisionRows(second.page, [decisionB.id, decisionA.id])
      await expectCommentsTab(second.page, itemA.meta.title, commentA)
      await expectCommentsTab(second.page, itemB.meta.title, commentB)
      await clickMenuLabel(second.page, "Döntések")
      await expectScreen(second.page, "Döntések")
      await waitForDecisionRows(second.page, [decisionB.id, decisionA.id])

      const refused = await attemptDecision(deskUrl, uploadedB.reviewId, {
        outcome: "rejected",
        note: "Ez az elutasított módosítás nem írhat felül semmit.",
      })
      expect(refused.status).toBe(409)
      expect(refused.body).toContain("status")

      await Promise.all(pages.map(async (page) => {
        const rows = await waitForDecisionRows(page, [decisionB.id, decisionA.id])
        expect(pairs(rows)).toEqual([
          { id: decisionB.id, note: noteB },
          { id: decisionA.id, note: noteA },
        ])
        expect(rows[0]?.outcome).toBe("Elfogadva változtatással")
        expect(rows[1]?.outcome).toBe("Elfogadva")
      }))
      await Promise.all(pages.map(async (page) => {
        await expectCommentsTab(page, itemA.meta.title, commentA)
        await expectCommentsTab(page, itemB.meta.title, commentB)
      }))
    } finally {
      await Promise.all([first.context.close(), second.context.close()])
    }
  })
}

test("shows the oldest-first waiting order and newest-first saved decisions across live update, reconnect and reload", async ({
  browser,
  deskUrl,
}) => {
  const first = await openBrowserPage(browser, deskConditions)
  const second = await openBrowserPage(browser, deskConditions)
  try {
    const textMeta = textItem({
      title: "Szöveges tétel a listában",
      question: "Rendben van a szöveg?",
      sessionId: "s-route-text",
      issueKey: "ROUTE-TEXT",
    })
    const imageMeta = await pairItem({
      title: "Képes tétel a listában",
      question: "Rendben van a kép?",
      sessionId: "s-route-image",
      issueKey: "ROUTE-IMAGE",
      colors: [11, 22],
      choices: [acceptOption],
    })
    await openDeskPage(first.page, `${deskUrl}/`, deskConditions)
    await openDeskPage(second.page, `${deskUrl}/`, deskConditions)
    await expectScreen(first.page, "Várakozók")
    await expectScreen(second.page, "Várakozók")

    const uploadedText = await uploadReview(deskUrl, textMeta.meta, textMeta.files, "2026-12-11T19:00:00.000Z")
    const uploadedImage = await uploadReview(deskUrl, imageMeta.meta, imageMeta.files, "2026-12-11T19:01:00.000Z")
    expect(uploadedText.reviewId).not.toBe("")
    expect(uploadedImage.reviewId).not.toBe("")
    expect(uploadedText.reviewId).not.toBe(uploadedImage.reviewId)
    const sampleNames = {
      "r-route-text": uploadedText.reviewId,
      "r-route-image": uploadedImage.reviewId,
    } as const
    console.log(JSON.stringify(sampleNames))
    const waitingIds = [sampleNames["r-route-text"], sampleNames["r-route-image"]]
    await waitForInboxRows(first.page, waitingIds)
    await waitForInboxRows(second.page, waitingIds)

    await reconnectAfterOffline(second.page, second.context)
    await waitForInboxRows(first.page, waitingIds)
    await waitForInboxRows(second.page, waitingIds)

    await clickMenuLabel(second.page, "Döntések")
    await expectScreen(second.page, "Döntések")

    const textNote = "A szállítási határidő rendben van."
    const imageNote = "A képpár rendben van."
    await setClock(deskUrl, "2026-12-11T20:31:00.000Z")
    await openReviewFromPalette(first.page, textMeta.meta.title)
    const textDecision = await saveDecisionThroughPanel(first.page, {
      note: textNote,
      button: "Elfogadom",
    })
    expect(textDecision).toMatchObject({
      reviewId: sampleNames["r-route-text"],
      outcome: "accepted",
      note: textNote,
    })
    await waitForDecisionRows(second.page, [textDecision.id])

    await setClock(deskUrl, "2026-12-11T20:32:00.000Z")
    await openReviewFromPalette(first.page, imageMeta.meta.title)
    const imageDecision = await saveDecisionThroughPanel(first.page, {
      option: "Rendben van",
      note: imageNote,
      button: "Elfogadom",
    })
    expect(imageDecision).toMatchObject({
      reviewId: sampleNames["r-route-image"],
      outcome: "accepted",
      optionLabel: "Rendben van",
      note: imageNote,
    })
    const expectedPairs = [
      { id: imageDecision.id, note: imageNote },
      { id: textDecision.id, note: textNote },
    ]
    console.log(JSON.stringify(expectedPairs))
    await waitForDecisionRows(second.page, [imageDecision.id, textDecision.id])
    expect(pairs(await readDecisionRows(second.page))).toEqual(expectedPairs)

    await clickMenuLabel(first.page, "Döntések")
    await expectScreen(first.page, "Döntések")
    await waitForDecisionRows(first.page, [imageDecision.id, textDecision.id])
    expect(pairs(await readDecisionRows(first.page))).toEqual(expectedPairs)

    await reconnectAfterOffline(second.page, second.context)
    expect(pairs(await waitForDecisionRows(first.page, [imageDecision.id, textDecision.id]))).toEqual(expectedPairs)
    expect(pairs(await waitForDecisionRows(second.page, [imageDecision.id, textDecision.id]))).toEqual(expectedPairs)

    for (const page of [first.page, second.page]) {
      await page.goto(`${deskUrl}/?screen=decisions`)
      await expectScreen(page, "Döntések")
      expect(pairs(await waitForDecisionRows(page, [imageDecision.id, textDecision.id]))).toEqual(expectedPairs)
    }
    const pictureFolder = fileURLToPath(
      evidenceUrl(suite.syncEvidence)
    )
    await captureSynchronized(first.page, second.page, "synchronized-app-screens.png", deskConditions, pictureFolder)
    await capture(first.page, "app-decisions.png", defaults.scenarios.desktopWidth, pictureFolder)
  } finally {
    await first.context.close()
    await second.context.close()
  }
})

test("filters the waiting list to the clicked sidebar issue and back to the full list", async ({
  browser,
  deskUrl,
}) => {
  const view = await openBrowserPage(browser, deskConditions)
  try {
    const textMeta = textItem({
      title: "Issue szűrő szöveg",
      question: "Rendben van a szöveg?",
      sessionId: "s-filter-text",
      issueKey: "ROUTE-TEXT",
    })
    const imageMeta = await pairItem({
      title: "Issue szűrő kép",
      question: "Rendben van a kép?",
      sessionId: "s-filter-image",
      issueKey: "ROUTE-IMAGE",
      colors: [31, 42],
    })
    const uploadedText = await uploadReview(deskUrl, textMeta.meta, textMeta.files, "2026-12-11T19:00:00.000Z")
    const uploadedImage = await uploadReview(deskUrl, imageMeta.meta, imageMeta.files, "2026-12-11T19:01:00.000Z")
    const waitingIds = [uploadedText.reviewId, uploadedImage.reviewId]
    await openDeskPage(view.page, `${deskUrl}/`, deskConditions)
    await expectScreen(view.page, "Várakozók")
    await waitForInboxRows(view.page, waitingIds)

    const issueButton = view.page.locator('[data-sidebar="menu-button"]').filter({ hasText: "ROUTE-TEXT" }).first()
    await expect(issueButton).toBeVisible()
    await issueButton.click()
    await waitForInboxRows(view.page, [uploadedText.reviewId])
    await issueButton.click()
    await waitForInboxRows(view.page, waitingIds)
  } finally {
    await view.context.close()
  }
})

const markRegion = { name: "Jelölések", exact: true }
const frameLabel = "Vezérlőpult, 390 px"
const markText = "A Leírás mező túl széles."
const editedText = "A Leírás mező továbbra is túl széles."
const agentMarker = {
  n: 1,
  frameId: "frame-01",
  author: "agent",
  note: "Nézd meg a heti oszlopdiagramot a mobil vezérlőpulton.",
  x: 0.1,
  y: 0.2,
  w: 0.3,
  h: 0.4,
} as const

async function seedBatch(deskUrl: string) {
  const item = await batchItem({ title: "Sorozat jelöléseinek szinkronizálása", question: "Rendben vannak az admin oldalak?" })
  const { reviewId } = await uploadReview(deskUrl, { ...item.meta, markers: [agentMarker] }, item.files, "2026-12-11T19:00:00.000Z")
  return { reviewId, title: item.meta.title }
}

async function storedMarkers(deskUrl: string, reviewId: string): Promise<readonly Marker[]> {
  const review = (await readDeskReviews(deskUrl)).find(({ id }) => id === reviewId)
  if (review?.kind !== "batch") throw new Error("Missing the stored batch review")
  return review.markers
}

function batchEditor(page: Page) {
  const detail = page.locator("[data-batch-detail]")
  const rows = detail.getByRole("region", markRegion).getByRole("listitem")
  return {
    detail,
    frame: detail.locator("[data-frame-id]"),
    picture: detail.getByRole("img"),
    change: detail.getByRole("button", { name: "Változtatni X" }),
    note: detail.getByRole("textbox", { name: "Mit látsz itt?" }),
    save: detail.getByRole("button", { name: "Mentés", exact: true }),
    draft: detail.locator("[data-mark-draft]"),
    verdict: detail.locator("[data-frame-id] > div:first-child [data-slot=badge]"),
    rows,
    userRows: rows.filter({ has: page.getByText("Te", { exact: true }) }),
    drawings: (n: number) => detail.getByRole("button", { name: `${String(n)}. jelölés, ${frameLabel}`, exact: true }),
  }
}

async function drawMark(page: Page, text: string) {
  const ui = batchEditor(page)
  await ui.change.click()
  expect(await rendered(ui.picture, () => ui.picture.evaluate((img) => img instanceof HTMLImageElement && img.complete && img.naturalWidth > 0), matches(true))).toBe(true)
  await ui.picture.scrollIntoViewIfNeeded()
  const bounds = await ui.picture.boundingBox()
  if (!bounds) throw new Error("Missing the picture bounds")
  await page.mouse.move(bounds.x + bounds.width * 0.1, bounds.y + bounds.height * 0.55)
  await page.mouse.down()
  try {
    await page.mouse.move(bounds.x + bounds.width * 0.9, bounds.y + bounds.height * 0.75, { steps: defaults.scenarios.dragSteps })
  } finally {
    await page.mouse.up()
  }
  await ui.note.fill(text)
}

function collectMarkPosts(page: Page, reviewId: string): string[] {
  const posts: string[] = []
  page.on("request", (request) => {
    if (request.method() === "POST" && new URL(request.url()).pathname === reviewsRoutes.saveMark.replace(":reviewId", encodeURIComponent(reviewId))) {
      posts.push(request.url())
    }
  })
  return posts
}

async function expectSavedOnce(page: Page, deskUrl: string, reviewId: string, agent: Marker, note: string): Promise<string> {
  const ui = batchEditor(page)
  await expect(ui.userRows).toHaveCount(1)
  await expect(ui.rows).toHaveCount(2)
  await expect(ui.rows).toHaveText([/^1Agent/u, /^2Te/u])
  await expect(ui.userRows.getByText(note, { exact: true })).toBeVisible()
  await expect(ui.drawings(1)).toHaveCount(1)
  await expect(ui.drawings(2)).toHaveCount(1)
  await expect(ui.draft).toHaveCount(0)
  await expect(ui.frame).toHaveAttribute("data-frame-id", "frame-01")
  await expect(ui.verdict).toHaveText("Változtatás kell")
  return expectStoredMark(deskUrl, reviewId, agent, note)
}

async function expectStoredMark(deskUrl: string, reviewId: string, agent: Marker, note: string): Promise<string> {
  const stored = await storedMarkers(deskUrl, reviewId)
  const [user, ...others] = stored.filter(({ author }) => author === "user")
  if (!user || others.length > 0) throw new Error("Expected exactly one stored user marker")
  expect(user).toMatchObject({ frameId: "frame-01", n: 2, note })
  expect(user.id).not.toBe("")
  expect(stored.filter(({ author }) => author === "agent")).toStrictEqual([agent])
  return user.id
}

async function reopenBatch(page: Page, reviewId: string, title: string) {
  await expectScreen(page, "Várakozók")
  await waitForInboxRows(page, [reviewId])
  await openReviewFromInbox(page, reviewId)
  await expectCleanViewer(page, title)
  await page.getByRole("button", { name: `${frameLabel} vissza a szerkesztőbe`, exact: true }).click()
}

async function expectReopenEditDelete(page: Page, deskUrl: string, reviewId: string, title: string, agent: Marker, userId: string) {
  const ui = batchEditor(page)
  await page.reload()
  await reopenBatch(page, reviewId, title)
  expect(await expectSavedOnce(page, deskUrl, reviewId, agent, markText)).toBe(userId)

  await ui.detail.getByRole("button", { name: "2. jelölés szerkesztése" }).click()
  await ui.detail.getByRole("textbox", { name: "A 2. jelölés szövege" }).fill(editedText)
  const patched = page.waitForResponse((response) =>
    response.request().method() === "PATCH" && response.url().includes("/markers/") && response.ok())
  await ui.save.click()
  await patched
  await expect(ui.detail.getByRole("textbox", { name: "A 2. jelölés szövege" })).toHaveCount(0)
  expect(await expectSavedOnce(page, deskUrl, reviewId, agent, editedText)).toBe(userId)
  await expect(ui.userRows.getByText(markText, { exact: true })).toHaveCount(0)

  const deleted = page.waitForResponse((response) =>
    response.request().method() === "DELETE" && response.url().includes("/markers/") && response.ok())
  await ui.detail.getByRole("button", { name: "2. jelölés törlése" }).click()
  await deleted
  await expect(ui.userRows).toHaveCount(0)
  await expect(ui.rows).toHaveCount(1)
  await expect(ui.rows.getByText(agentMarker.note, { exact: true })).toBeVisible()
  await expect(ui.drawings(2)).toHaveCount(0)
  await expect(ui.drawings(1)).toHaveCount(1)
  await expect(ui.verdict).toHaveCount(0)
  expect(await storedMarkers(deskUrl, reviewId)).toStrictEqual([agent])
}

test("shows one batch mark when its live event arrives before the POST response", async ({ browser, deskUrl }) => {
  const view = await openBrowserPage(browser, deskConditions)
  const { page } = view
  try {
    const { reviewId, title } = await seedBatch(deskUrl)
    const [agent, ...others] = await storedMarkers(deskUrl, reviewId)
    if (agent === undefined || others.length > 0) throw new Error("Expected exactly the seeded agent marker")
    const posts = collectMarkPosts(page, reviewId)
    await openDeskPage(page, `${deskUrl}/`, deskConditions)
    await waitForInboxRows(page, [reviewId])
    await openReviewFromInbox(page, reviewId)
    await expectCleanViewer(page, title)
    const ui = batchEditor(page)
    await expect(ui.frame).toHaveAttribute("data-frame-id", "frame-01")
    await expect(ui.userRows).toHaveCount(0)

    const requested = Promise.withResolvers<boolean>()
    const release = Promise.withResolvers<undefined>()
    await page.route(`**${reviewsRoutes.saveMark.replace(":reviewId", encodeURIComponent(reviewId))}`, async (route) => {
      try {
        expect(route.request().method()).toBe("POST")
        const response = await route.fetch()
        requested.resolve(response.ok())
        await release.promise
        await route.fulfill({ response })
      } catch (error) {
        requested.reject(error)
        await route.abort()
      }
    }, { times: 1 })
    let userId: string
    try {
      await drawMark(page, markText)
      await ui.save.click()
      expect(await requested.promise).toBe(true)
      await expect(ui.userRows).toHaveCount(1)
      await expect(ui.drawings(2)).toHaveCount(1)
      await expect(ui.note).toBeVisible()
      userId = await expectStoredMark(deskUrl, reviewId, agent, markText)
    } finally {
      release.resolve(undefined)
    }
    await expect(ui.note).toHaveCount(0)
    await expect(ui.detail).toBeFocused()
    expect(await expectSavedOnce(page, deskUrl, reviewId, agent, markText)).toBe(userId)
    expect(posts).toHaveLength(1)
    await expectReopenEditDelete(page, deskUrl, reviewId, title, agent, userId)
  } finally {
    await view.context.close()
  }
})

test("shows one batch mark when the POST response arrives before its live event", async ({ browser, deskUrl }) => {
  const view = await openBrowserPage(browser, deskConditions)
  const { page } = view
  try {
    const { reviewId, title } = await seedBatch(deskUrl)
    const [agent, ...others] = await storedMarkers(deskUrl, reviewId)
    if (agent === undefined || others.length > 0) throw new Error("Expected exactly the seeded agent marker")
    await page.addInitScript(({ reviewId: target, frameId, stream }) => {
      const isHeldMark = (data: unknown): boolean => {
        if (typeof data !== "string") return false
        const event: unknown = JSON.parse(data)
        if (typeof event !== "object" || event === null) return false
        if (!("kind" in event) || event.kind !== "mark" || !("reviewId" in event) || event.reviewId !== target) return false
        if (!("mark" in event) || typeof event.mark !== "object" || event.mark === null) return false
        return "author" in event.mark && event.mark.author === "user" && "frameId" in event.mark && event.mark.frameId === frameId
      }
      const spent = "held-mark-spent"
      let held: (() => void) | undefined
      window.addEventListener("release-held-mark", () => {
        if (!held) throw new Error("No mark event to release")
        sessionStorage.setItem(spent, "true")
        held()
        held = undefined
        document.documentElement.dataset["markReleased"] = "true"
      }, { once: true })
      class GatedEventSource extends EventSource {
        override get onmessage() {
          return super.onmessage
        }
        override set onmessage(handler: ((this: EventSource, event: MessageEvent) => unknown) | null) {
          if (handler === null || new URL(this.url).pathname !== stream) {
            super.onmessage = handler
            return
          }
          super.onmessage = (event: MessageEvent) => {
            if (held === undefined && sessionStorage.getItem(spent) === null && isHeldMark(event.data)) {
              held = () => handler.call(this, event)
              document.documentElement.dataset["markHeld"] = "true"
              return
            }
            return handler.call(this, event)
          }
        }
      }
      window.EventSource = GatedEventSource
    }, { reviewId, frameId: agentMarker.frameId, stream: eventsRoutes.stream })
    const posts = collectMarkPosts(page, reviewId)
    await openDeskPage(page, `${deskUrl}/`, deskConditions)
    await waitForInboxRows(page, [reviewId])
    await openReviewFromInbox(page, reviewId)
    await expectCleanViewer(page, title)
    const ui = batchEditor(page)
    await expect(ui.frame).toHaveAttribute("data-frame-id", "frame-01")
    await expect(ui.userRows).toHaveCount(0)

    await drawMark(page, markText)
    await ui.save.click()
    await expect(page.locator("html")).toHaveAttribute("data-mark-held", "true")
    await expect(ui.note).toHaveCount(0)
    await expect(ui.detail).toBeFocused()
    const userId = await expectSavedOnce(page, deskUrl, reviewId, agent, markText)
    await expect(page.locator("html")).not.toHaveAttribute("data-mark-released", "true")

    await page.evaluate(() => {
      window.dispatchEvent(new Event("release-held-mark"))
    })
    await expect(page.locator("html")).toHaveAttribute("data-mark-released", "true")
    expect(await expectSavedOnce(page, deskUrl, reviewId, agent, markText)).toBe(userId)
    await clickMenuLabel(page, "Várakozók")
    await reopenBatch(page, reviewId, title)
    expect(await expectSavedOnce(page, deskUrl, reviewId, agent, markText)).toBe(userId)
    expect(posts).toHaveLength(1)
    await expectReopenEditDelete(page, deskUrl, reviewId, title, agent, userId)
  } finally {
    await view.context.close()
  }
})
