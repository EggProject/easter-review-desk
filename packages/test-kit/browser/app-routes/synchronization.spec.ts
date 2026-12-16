import { fileURLToPath } from "node:url"
import { expect, type Page } from "@playwright/test"
import {
  attemptDecision,
  readDeskReviews,
  setClock,
  uploadReview,
} from "./api.ts"
import { acceptOption, pairItem, textItem } from "./fixtures.ts"
import { deskTest } from "./harness.ts"
import {
  capture,
  captureSynchronized,
  clickMenuLabel,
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

test("keeps two Chrome contexts synchronized through real panel writes, reconnect, reload and a refused change", async ({
  browser,
  deskUrl,
}) => {
  const first = await openBrowserPage(browser)
  const second = await openBrowserPage(browser)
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
    await openDeskPage(first.page, `${deskUrl}/`)
    await openDeskPage(second.page, `${deskUrl}/`)
    await expectScreen(first.page, "Várakozók")
    await expectScreen(second.page, "Várakozók")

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

    for (const page of [first.page, second.page]) {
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
    }
    for (const page of [first.page, second.page]) {
      await expectCommentsTab(page, itemA.meta.title, commentA)
      await expectCommentsTab(page, itemB.meta.title, commentB)
      await clickMenuLabel(page, "Döntések")
      await expectScreen(page, "Döntések")
      await waitForDecisionRows(page, [decisionB.id, decisionA.id])
    }
    await captureSynchronized(first.page, second.page, "synchronized-app-screens.png")

    await reconnectAfterOffline(second.page, second.context)
    for (const page of [first.page, second.page]) {
      const rows = await waitForDecisionRows(page, [decisionB.id, decisionA.id])
      expect(rows[0]?.outcome).toBe("Elfogadva változtatással")
      expect(rows[1]?.outcome).toBe("Elfogadva")
    }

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

    for (const page of [first.page, second.page]) {
      const rows = await waitForDecisionRows(page, [decisionB.id, decisionA.id])
      expect(pairs(rows)).toEqual([
        { id: decisionB.id, note: noteB },
        { id: decisionA.id, note: noteA },
      ])
      expect(rows[0]?.outcome).toBe("Elfogadva változtatással")
      expect(rows[1]?.outcome).toBe("Elfogadva")
    }
    for (const page of [first.page, second.page]) {
      await expectCommentsTab(page, itemA.meta.title, commentA)
      await expectCommentsTab(page, itemB.meta.title, commentB)
    }
  } finally {
    await first.context.close()
    await second.context.close()
  }
})

test("shows the oldest-first waiting order and newest-first saved decisions across live update, reconnect and reload", async ({
  browser,
  deskUrl,
}) => {
  const first = await openBrowserPage(browser)
  const second = await openBrowserPage(browser)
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
    await openDeskPage(first.page, `${deskUrl}/`)
    await openDeskPage(second.page, `${deskUrl}/`)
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
      new URL("../../../../docs/evidence/issue-290/", import.meta.url)
    )
    await captureSynchronized(first.page, second.page, "synchronized-app-screens.png", pictureFolder)
    await capture(first.page, "app-decisions.png", pictureFolder)
  } finally {
    await first.context.close()
    await second.context.close()
  }
})

test("filters the waiting list to the clicked sidebar issue and back to the full list", async ({
  browser,
  deskUrl,
}) => {
  const view = await openBrowserPage(browser)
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
    await openDeskPage(view.page, `${deskUrl}/`)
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
