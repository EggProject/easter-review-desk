import { matches, rendered } from "@easter-review-desk/browser-harness/browser/rendered"
import { deskConditions } from "@easter-review-desk/browser-harness/config"
import { config as defaults } from "@easter-review-desk/browser-harness/config"
import { noOptionLabel } from "@easter-review-desk/domain-schemas/decision"
import { queriesRoutes } from "@easter-review-desk/http-contract/queries/group"
import { evidenceUrl, suite } from "./config.ts"
import { fileURLToPath } from "node:url"
import { DecisionResults } from "@easter-review-desk/http-contract/queries/shapes"
import { expect, type Page } from "@playwright/test"
import { Schema } from "effect"
import {
  postDecision,
  readDecisionDetail,
  setClock,
  sha256,
  uploadFiles,
  uploadReview,
  type SavedDecision,
} from "@easter-review-desk/test-fixtures/browser/app-routes/api"
import { acceptOption, archiveHtmlItem, archivePairItem, type FixtureItem } from "./fixtures.ts"
import { expectSearchLabels } from "./decision-language.ts"
import { deskTest } from "./harness.ts"
import {
  capture,
  clickMenuLabel,
  expectCleanViewer,
  expectFrameReady,
  expectScreen,
  imageHash,
  openDeskPage,
  openReviewFromInbox,
  readDecisionRows,
  saveDecisionThroughPanel,
  waitForDecisionRows,
  waitForImages,
  waitForInboxRows,
} from "./reads.ts"

const test = deskTest()
const noOption = "Egyik sem"
const decodeResults = Schema.decodeUnknownSync(DecisionResults)
const evidenceFolder = fileURLToPath(evidenceUrl(suite.archiveEvidence))

function fileHashes(item: FixtureItem): readonly string[] {
  return item.files.map((entry) => sha256(entry.bytes))
}

async function fetchHashes(urls: readonly string[]): Promise<readonly string[]> {
  return Promise.all(urls.map(async (url) => {
    const response = await fetch(url)
    expect(response.status, url).toBe(200)
    return sha256(new Uint8Array(await response.arrayBuffer()))
  }))
}

function pairSources(detail: Awaited<ReturnType<typeof readDecisionDetail>>): readonly string[] {
  return (detail.round.sides ?? []).flatMap((side) => side.shots.map((shot) => shot.src))
}

function htmlSources(detail: Awaited<ReturnType<typeof readDecisionDetail>>): readonly string[] {
  return (detail.round.panes ?? []).map((pane) => {
    const source = pane.bundle.files[pane.bundle.entry]
    if (source === undefined) throw new Error(`missing archived HTML source for ${pane.id}`)
    return source
  })
}

async function expectArchivedSentence(page: Page, first: string, second: string): Promise<void> {
  await expect(page.getByText(first, { exact: true })).toBeVisible()
  await expect(page.getByText(second, { exact: true })).toHaveCount(0)
}

async function openDecisionSheet(page: Page, decisionId: string) {
  await page.getByRole("button", { name: `${decisionId} részletei`, exact: true }).click()
  const dialog = page.getByRole("dialog", { name: "Döntés részletei" })
  await expect(dialog).toBeVisible()
  return dialog
}

async function prepareRound(round: 1 | 2) {
  const pair = await archivePairItem(round)
  const html = archiveHtmlItem(round)
  return { pair, html, pairFiles: await uploadFiles(pair.files), htmlFiles: await uploadFiles(html.files) }
}

type Round = Awaited<ReturnType<typeof prepareRound>>
const archiveTest = test.extend<object, { rounds: readonly [Round, Round] }>({
  rounds: [async ({}, use) => { await use(await Promise.all([prepareRound(1), prepareRound(2)])) }, { scope: "worker" }],
})

archiveTest("shows the missing item message when the archived review is absent from the snapshot", async ({
  deskUrl, page, rounds: [first],
}) => {
  const { reviewId } = await uploadReview(deskUrl, first.pair.meta, first.pairFiles, "2026-12-11T19:00:00.000Z")
  const decision = await postDecision(deskUrl, reviewId, { outcome: "accepted", optionId: acceptOption.id, note: "" },
    "2026-12-11T19:10:00.000Z")
  const detail = await readDecisionDetail(deskUrl, decision.id)
  await openDeskPage(page, `${deskUrl}/?screen=decisions`, deskConditions)
  await waitForDecisionRows(page, [decision.id])
  const path = queriesRoutes.decisionDetail.replace(":decisionId", encodeURIComponent(decision.id))
  await page.route(url => url.pathname === path, route => route.fulfill({
    json: { ...detail, decision: { ...detail.decision, reviewId: "absent" } },
  }), { times: 1 })
  const sheet = await openDecisionSheet(page, decision.id)
  await sheet.getByRole("button", { name: "Tétel megnyitása", exact: true }).click()
  await expect(page.getByText("Ez a tétel nem található", { exact: true })).toBeVisible()
  await expect(page.getByTestId("image-viewer")).toHaveCount(0)
})

archiveTest("keeps an item comment draft when search opens the current round of the archived item", async ({
  deskUrl, page, rounds: [first, second],
}) => {
  const { reviewId } = await uploadReview(deskUrl, first.pair.meta, first.pairFiles, "2026-12-11T19:00:00.000Z")
  const decision = await postDecision(deskUrl, reviewId, { outcome: "accepted", optionId: acceptOption.id, note: "" },
    "2026-12-11T19:10:00.000Z")
  const current = { ...second.pair.meta, reviewId, title: "Átdolgozott képpár" }
  await uploadReview(deskUrl, current, second.pairFiles, "2026-12-11T19:20:00.000Z")
  await openDeskPage(page, `${deskUrl}/?screen=decisions`, deskConditions)
  await waitForDecisionRows(page, [decision.id])
  const sheet = await openDecisionSheet(page, decision.id)
  await sheet.getByRole("button", { name: "Tétel megnyitása", exact: true }).click()
  await expectCleanViewer(page, first.pair.meta.title)
  await page.getByRole("tab", { name: "Megjegyzések (0)", exact: true }).click()
  const draft = page.getByLabel("Új megjegyzés az egész tételhez")
  const text = "Mindkét körre vonatkozó kérdés"
  await draft.fill(text)
  await page.keyboard.press("Control+k")
  const palette = page.getByRole("dialog", { name: "Keresés" })
  await palette.getByPlaceholder("Keresés...").fill(current.title)
  await palette.getByRole("option").filter({ hasText: current.title }).click()
  await expect(page.getByRole("alertdialog")).toHaveCount(0)
  await expectCleanViewer(page, current.title)
  await expectScreen(page, current.title)
  await expect(draft).toHaveValue(text)
})

archiveTest("keeps the original decision, question and sources in the archived viewer while the current route shows the second round", async ({
  deskUrl,
  page,
  rounds: [first, second],
}) => {
  const { pair: pair1, html: html1 } = first
  const { pair: pair2, html: html2 } = second
  const pairFirst = await uploadReview(deskUrl, pair1.meta, first.pairFiles, "2026-12-11T19:00:00.000Z")
  const htmlFirst = await uploadReview(deskUrl, html1.meta, first.htmlFiles, "2026-12-11T19:01:00.000Z")
  expect(pairFirst.round).toBe(1)
  expect(htmlFirst.round).toBe(1)
  const pairId = pairFirst.reviewId
  const htmlId = htmlFirst.reviewId
  const pairQuestion1 = pair1.meta.question
  const htmlQuestion1 = html1.meta.question
  const pairHashes1 = fileHashes(pair1)
  const htmlHashes1 = fileHashes(html1)
  expect(pairHashes1).toHaveLength(2)
  expect(htmlHashes1).toHaveLength(2)
  expect(new Set([...pairHashes1, ...htmlHashes1]).size).toBe(4)

  await openDeskPage(page, `${deskUrl}/`, deskConditions)
  await expectScreen(page, "Várakozók")
  await waitForInboxRows(page, [pairId, htmlId])
  const pairNote = "Az első kör képpárja rendben."
  const htmlNote = "Az első kör HTML oldala rendben."
  await openReviewFromInbox(page, pairId)
  await expectScreen(page, pair1.meta.title)
  await setClock(deskUrl, "2026-12-11T20:31:00.000Z")
  const pairDecision: SavedDecision = await saveDecisionThroughPanel(page, {
    option: "Rendben van",
    note: pairNote,
    button: "Elfogadom",
  })
  expect(pairDecision).toMatchObject({
    reviewId: pairId,
    outcome: "accepted",
    optionLabel: "Rendben van",
    note: pairNote,
  })

  await clickMenuLabel(page, "Várakozók")
  await expectScreen(page, "Várakozók")
  await waitForInboxRows(page, [htmlId])
  await openReviewFromInbox(page, htmlId)
  await expectScreen(page, html1.meta.title)
  await setClock(deskUrl, "2026-12-11T20:32:00.000Z")
  const htmlDecision: SavedDecision = await saveDecisionThroughPanel(page, {
    option: "Rendben van",
    note: htmlNote,
    button: "Elfogadom",
  })
  expect(htmlDecision).toMatchObject({
    reviewId: htmlId,
    outcome: "accepted",
    optionLabel: "Rendben van",
    note: htmlNote,
  })

  const revision = {
    ...pair2.meta, reviewId: pairId, title: "Átdolgozott képpár", issueKey: "ARCHIVE-2", sessionId: "s-revised",
  }
  const pairSecond = await uploadReview(deskUrl, revision, second.pairFiles, "2026-12-11T20:40:00.000Z")
  const htmlSecond = await uploadReview(deskUrl, { ...html2.meta, reviewId: htmlId }, second.htmlFiles, "2026-12-11T20:41:00.000Z")
  expect(pairSecond).toMatchObject({ reviewId: pairId, round: 2 })
  expect(htmlSecond).toMatchObject({ reviewId: htmlId, round: 2 })
  const pairQuestion2 = pair2.meta.question
  const htmlQuestion2 = html2.meta.question
  const pairHashes2 = fileHashes(pair2)
  const htmlHashes2 = fileHashes(html2)
  expect(pairQuestion1).not.toBe(pairQuestion2)
  expect(htmlQuestion1).not.toBe(htmlQuestion2)
  expect(pairHashes2[0]).not.toBe(pairHashes1[0])
  expect(pairHashes2[1]).not.toBe(pairHashes1[1])
  expect(htmlHashes2[0]).not.toBe(htmlHashes1[0])
  expect(htmlHashes2[1]).not.toBe(htmlHashes1[1])

  const pairDetail = await readDecisionDetail(deskUrl, pairDecision.id)
  expect(pairDetail.decision).toMatchObject({
    id: pairDecision.id,
    reviewId: pairId,
    reviewTitle: pair1.meta.title,
    outcome: "accepted",
    optionLabel: "Rendben van",
    note: pairNote,
  })
  expect(pairDetail.round.question).toBe(pairQuestion1)
  expect(pairDetail.round.question).not.toBe(pairQuestion2)
  const pairArchivedHashes = await fetchHashes(pairSources(pairDetail).map((src) => `${deskUrl}${src}`))
  expect(pairArchivedHashes).toEqual(pairHashes1)

  const htmlDetail = await readDecisionDetail(deskUrl, htmlDecision.id)
  expect(htmlDetail.decision).toMatchObject({
    id: htmlDecision.id,
    reviewId: htmlId,
    reviewTitle: html1.meta.title,
    outcome: "accepted",
    optionLabel: "Rendben van",
    note: htmlNote,
  })
  expect(htmlDetail.round.question).toBe(htmlQuestion1)
  expect(htmlDetail.round.question).not.toBe(htmlQuestion2)
  const htmlArchivedHashes = await fetchHashes(htmlSources(htmlDetail).map((src) => `${deskUrl}${src}`))
  expect(htmlArchivedHashes).toEqual(htmlHashes1)

  await page.goto(`${deskUrl}/?screen=decisions`)
  await expectScreen(page, "Döntések")
  await waitForDecisionRows(page, [htmlDecision.id, pairDecision.id])

  const pairSheet = await openDecisionSheet(page, pairDecision.id)
  for (const expected of ["Elfogadva", "Rendben van", pairNote, pair1.meta.title, pairQuestion1]) {
    await expect(pairSheet.getByText(expected, { exact: true }).first()).toBeVisible()
  }
  await expect(pairSheet.getByText(pairQuestion2, { exact: true })).toHaveCount(0)
  const thumbnail = pairSheet.getByRole("img")
  await expect(thumbnail).toHaveCount(1)
  await expect(thumbnail).toBeVisible()
  await expect(thumbnail).toHaveAttribute("alt", "390 px széles képernyőkép")
  expect(await rendered(thumbnail, () => thumbnail.evaluate((image: HTMLImageElement) => image.naturalWidth), matches(390))).toBe(390)
  expect(await imageHash(thumbnail)).toBe(pairHashes1[0])
  await pairSheet.getByRole("button", { name: "Tétel megnyitása", exact: true }).click()
  await expectScreen(page, pair1.meta.title)
  await expectCleanViewer(page, pair1.meta.title)
  const reviewHeader = page.locator("header").filter({ has: page.getByRole("heading", { level: 1 }) })
  await expect(reviewHeader.getByText(pair1.meta.issueKey, { exact: true })).toBeVisible()
  await expect(reviewHeader.getByText(pair1.meta.sessionId, { exact: true })).toBeVisible()
  await expectArchivedSentence(page, pairQuestion1, pairQuestion2)
  await expect(page.getByText(pairNote, { exact: true })).toBeVisible()
  await expect(page.getByTestId("image-viewer")).toBeVisible()
  await expect(page.getByRole("group", { name: "Nézet", exact: true })).toBeVisible()
  await waitForImages(page, '[data-testid="image-shot"]', 2)
  const archivedShots = page.locator('[data-testid="image-shot"]')
  expect(await imageHash(archivedShots.nth(0))).toBe(pairHashes1[0])
  expect(await imageHash(archivedShots.nth(1))).toBe(pairHashes1[1])

  await page.goto(`${deskUrl}/?review=${encodeURIComponent(pairId)}`)
  await expectScreen(page, revision.title)
  await expectCleanViewer(page, revision.title)
  await expect(reviewHeader.getByText(revision.issueKey, { exact: true })).toBeVisible()
  await expect(reviewHeader.getByText(revision.sessionId, { exact: true })).toBeVisible()
  await expectArchivedSentence(page, pairQuestion2, pairQuestion1)
  await expect(page.getByTestId("image-viewer")).toBeVisible()
  await waitForImages(page, '[data-testid="image-shot"]', 2)
  const currentShots = page.locator('[data-testid="image-shot"]')
  expect(await imageHash(currentShots.nth(0))).toBe(pairHashes2[0])
  expect(await imageHash(currentShots.nth(1))).toBe(pairHashes2[1])

  await page.goto(`${deskUrl}/?screen=decisions`)
  await expectScreen(page, "Döntések")
  await waitForDecisionRows(page, [htmlDecision.id, pairDecision.id])
  await page.goBack()
  await expectScreen(page, revision.title)
  await expectArchivedSentence(page, pairQuestion2, pairQuestion1)
  await waitForImages(page, '[data-testid="image-shot"]', 2)
  expect(await imageHash(currentShots.nth(0))).toBe(pairHashes2[0])
  expect(await imageHash(currentShots.nth(1))).toBe(pairHashes2[1])
  await page.goForward()
  await expectScreen(page, "Döntések")
  await waitForDecisionRows(page, [htmlDecision.id, pairDecision.id])
  const htmlSheet = await openDecisionSheet(page, htmlDecision.id)
  for (const expected of ["Elfogadva", "Rendben van", htmlNote, html1.meta.title, htmlQuestion1]) {
    await expect(htmlSheet.getByText(expected, { exact: true }).first()).toBeVisible()
  }
  await expect(htmlSheet.getByText(htmlQuestion2, { exact: true })).toHaveCount(0)
  await expect(htmlSheet.getByRole("img")).toHaveCount(0)
  await htmlSheet.getByRole("button", { name: "Tétel megnyitása", exact: true }).click()
  await expectScreen(page, html1.meta.title)
  await expectCleanViewer(page, html1.meta.title)
  await expectArchivedSentence(page, htmlQuestion1, htmlQuestion2)
  await expect(page.getByText(htmlNote, { exact: true })).toBeVisible()
  await expect(page.getByTestId("html-viewer")).toBeVisible()
  await expect(page.locator('iframe[title="Régi"]')).toHaveAttribute(
    "src",
    `${deskUrl}/html/${encodeURIComponent(htmlId)}/1/old/index.html`
  )
  await expect(page.locator('iframe[title="Új"]')).toHaveAttribute(
    "src",
    `${deskUrl}/html/${encodeURIComponent(htmlId)}/1/new/index.html`
  )
  expect(await expectFrameReady(page, "Régi")).toContain("Első kör régi 1")
  expect(await expectFrameReady(page, "Új")).toContain("Első kör új 1")
  expect(await fetchHashes([
    await page.locator('iframe[title="Régi"]').evaluate((frame: HTMLIFrameElement) => frame.src),
    await page.locator('iframe[title="Új"]').evaluate((frame: HTMLIFrameElement) => frame.src),
  ])).toEqual(htmlHashes1)

  await page.goto(`${deskUrl}/?review=${encodeURIComponent(htmlId)}`)
  await expectScreen(page, html1.meta.title)
  await expectCleanViewer(page, html1.meta.title)
  await expectArchivedSentence(page, htmlQuestion2, htmlQuestion1)
  await expect(page.getByTestId("html-viewer")).toBeVisible()
  await expect(page.locator('iframe[title="Régi"]')).toHaveAttribute(
    "src",
    `${deskUrl}/html/${encodeURIComponent(htmlId)}/2/old/index.html`
  )
  await expect(page.locator('iframe[title="Új"]')).toHaveAttribute(
    "src",
    `${deskUrl}/html/${encodeURIComponent(htmlId)}/2/new/index.html`
  )
  expect(await expectFrameReady(page, "Régi")).toContain("Első kör régi 2")
  expect(await expectFrameReady(page, "Új")).toContain("Első kör új 2")
  expect(await fetchHashes([
    await page.locator('iframe[title="Régi"]').evaluate((frame: HTMLIFrameElement) => frame.src),
    await page.locator('iframe[title="Új"]').evaluate((frame: HTMLIFrameElement) => frame.src),
  ])).toEqual(htmlHashes2)
})

test("shows and finds Egyik sem immediately after rejecting without an option", async ({ deskUrl, page }) => {
  const softly = expect.configure({ soft: true })
  const pair = await archivePairItem(1)
  const { reviewId } = await uploadReview(deskUrl, pair.meta, pair.files, "2026-12-11T19:00:00.000Z")
  await openDeskPage(page, `${deskUrl}/`, deskConditions)
  await expectScreen(page, "Várakozók")
  await waitForInboxRows(page, [reviewId])
  await openReviewFromInbox(page, reviewId)
  await expectScreen(page, pair.meta.title)
  await setClock(deskUrl, "2026-12-11T20:31:00.000Z")
  const note = "Új tervet kérek."
  const decision = await saveDecisionThroughPanel(page, { note, button: "Egyik sem jó" })
  softly(decision, "POST response").toStrictEqual({
    id: decision.id, reviewId, outcome: "rejected", optionLabel: noOptionLabel, note,
  })

  await page.keyboard.press("Control+k")
  const palette = page.getByRole("dialog", { name: "Keresés" })
  await expect(palette).toBeVisible()
  await palette.getByPlaceholder("Keresés...").fill(noOption)
  await softly(palette.getByRole("option").filter({ hasText: decision.id }), "live palette")
    .toHaveText(`${decision.id} ${noOption} ${pair.meta.title}`)
  await capture(page, "palette.png", defaults.scenarios.desktopWidth, evidenceFolder)
  await page.keyboard.press("Control+k")
  await expect(palette).toBeHidden()

  await clickMenuLabel(page, "Döntések")
  await expectScreen(page, "Döntések")
  const [row] = await waitForDecisionRows(page, [decision.id])
  softly(row?.option, "table option").toBe(noOption)

  const searched = page.waitForResponse((response) => {
    const url = new URL(response.url())
    return url.pathname === queriesRoutes.searchDecisions && url.searchParams.get("text") === noOption
  })
  const field = page.getByPlaceholder("Keresés a döntések között")
  await field.fill(noOption)
  const response = await searched
  expect(response.status()).toBe(200)
  expectSearchLabels(response, "hu")
  const { decisions } = decodeResults(await response.json())
  softly(decisions.map(({ id, optionLabel }) => ({ id, optionLabel })), "decision search response").toEqual([
    { id: decision.id, optionLabel: noOption },
  ])
  softly(await rendered(page, async () => (await readDecisionRows(page)).map(({ id, option }) => ({ id, option })), matches([{ id: decision.id, option: noOption }])))
    .toEqual([{ id: decision.id, option: noOption }])
  await capture(page, "filtered-decisions.png", defaults.scenarios.desktopWidth, evidenceFolder)

  await field.fill("")
  await waitForDecisionRows(page, [decision.id])
  const detail = await readDecisionDetail(deskUrl, decision.id)
  softly(detail.decision, "archived detail").toStrictEqual({
    id: decision.id, reviewId, reviewTitle: pair.meta.title, issueKey: pair.meta.issueKey,
    sessionId: pair.meta.sessionId, outcome: "rejected", optionLabel: noOptionLabel, note, at: "2026-12-11T20:31:00.000Z",
  })
  const sheet = await openDecisionSheet(page, decision.id)
  await softly(sheet.getByText(noOption, { exact: true }), "decision sheet").toBeVisible()
  await capture(page, "decision-detail.png", defaults.scenarios.desktopWidth, evidenceFolder)
})
