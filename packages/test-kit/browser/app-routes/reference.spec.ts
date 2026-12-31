import { matches, rendered } from "@easter-review-desk/browser-harness/browser/rendered"
import { regionalOptions } from "../../playwright.config.ts"
import { config } from "@easter-review-desk/browser-harness/config"
import { expect, type Page, type TestInfo } from "@playwright/test"
import { test as base } from "@easter-review-desk/browser-harness/browser/pinned-theme"
import { postDecision, submitSample, uploadReview } from "@easter-review-desk/test-fixtures/browser/app-routes/api"
import { acceptOption, png, singleItem, textItem } from "./fixtures.ts"
import { rm } from "node:fs/promises"
import { buildAppBundle } from "./bundle.ts"
import { startDeskServer } from "./server.ts"
import { LIST_SELECTOR, readPreview, readRow, readSelectedId } from "../inbox/read.ts"
import {
  expectScreen,
  readActiveMenuLabels,
  readColumnLabels,
  readDecisionRows,
  readMenuLabels,
  waitForInboxRows,
} from "./reads.ts"
import { loadReferenceGolden, type ReferenceGolden } from "./reference-golden.ts"

interface Reference {
  deskUrl: string
  golden: ReferenceGolden
  waitingIds: readonly string[]
}

// The three screens read the same records. Each gets a new browser context.
const test = base.extend<object, { reference: Reference }>({
  reference: [async ({}, use) => {
    const bundle = await buildAppBundle()
    try {
      const server = await startDeskServer(bundle)
      try {
        const golden = await loadReferenceGolden()
        const state = await seedReferenceState(server.url, golden)
        await use({ deskUrl: server.url, golden, ...state })
      } finally {
        await server.stop()
      }
    } finally {
      await rm(bundle, { recursive: true, force: true })
    }
  }, { scope: "worker" }],
})
test.use({ ...config.browser, colorScheme: config.rendering.colorScheme, ...regionalOptions })

async function seedReferenceState(deskUrl: string, golden: ReferenceGolden): Promise<{ readonly waitingIds: readonly string[] }> {
  const waitingIds: string[] = []
  for (const [index, sample] of golden.samples.waiting.entries()) {
    const item = await singleItem({
      title: sample.title,
      question: sample.question,
      color: sample.color,
      issueKey: sample.issueKey,
      sessionId: sample.sessionId,
    })
    const at = new Date(Date.UTC(2026, 11, 11, 19, index * 10)).toISOString()
    const { reviewId } = await uploadReview(deskUrl, item.meta, item.files, at)
    waitingIds.push(reviewId)
  }
  for (const [index, sample] of golden.samples.decisions.entries()) {
    const item = textItem({
      title: sample.title,
      question: sample.question,
      issueKey: sample.issueKey,
      sessionId: sample.sessionId,
      ...(sample.optionId === undefined ? {} : { choices: [acceptOption] }),
    })
    const uploadAt = new Date(Date.UTC(2026, 11, 11, 18, index)).toISOString()
    const { reviewId } = await uploadReview(deskUrl, item.meta, item.files, uploadAt)
    const decisionAt = new Date(Date.UTC(2026, 11, 11, 21, 20 - index * 5)).toISOString()
    await postDecision(
      deskUrl,
      reviewId,
      {
        outcome: sample.outcome,
        note: sample.note,
        ...(sample.optionId === undefined ? {} : { optionId: sample.optionId }),
      },
      decisionAt
    )
  }
  for (const [index, sample] of golden.samples.submissions.entries()) {
    const bytes = await png(390, sample.color)
    const at = new Date(Date.UTC(2026, 11, 11, 19, 30 + index)).toISOString()
    await submitSample(
      deskUrl,
      {
        pageUrl: sample.pageUrl,
        pageTitle: sample.pageTitle,
        marks: [{
          picture: {
            src: `data:image/png;base64,${Buffer.from(bytes).toString("base64")}`,
            width: 390,
            height: 234,
            x: 0,
            y: 0,
            w: 1,
            h: 1,
          },
          note: sample.note,
        }],
        ...(sample.assigned === true
          ? { issueKey: sample.issueKey, sessionId: sample.sessionId }
          : {}),
      },
      at
    )
  }
  return { waitingIds }
}

async function openReferencePage(page: Page, url: string): Promise<void> {
  await page.emulateMedia({ colorScheme: config.rendering.colorScheme })
  await page.setViewportSize(config.browser.viewport)
  await page.goto(url)
}

async function captureReference(page: Page, testInfo: TestInfo, name: string, golden: ReferenceGolden): Promise<void> {
  expect(page.viewportSize()).toEqual({ width: golden.viewport.width, height: golden.viewport.height })
  expect(await page.evaluate(() => window.devicePixelRatio)).toBe(golden.viewport.deviceScaleFactor)
  await page.addStyleTag({
    content: "* { transition-duration: 0s !important; animation-duration: 0s !important; }",
  })
  await page.evaluate(async () => {
    await document.fonts.ready
  })
  await page.screenshot({ path: testInfo.outputPath(name) })
}

async function expectShell(page: Page, golden: ReferenceGolden, screen: "inbox" | "decisions" | "submissions"): Promise<void> {
  const reference = golden.shell.screens[screen]
  await expectScreen(page, reference.header)
  expect(await readActiveMenuLabels(page)).toEqual([reference.activeMenu])
  expect((await readMenuLabels(page)).slice(0, golden.shell.menuLabels.length)).toEqual(golden.shell.menuLabels)
}

test("reference: shell and inbox J preview at the reference viewport", async ({ page, reference }, testInfo) => {
  const { deskUrl, golden, waitingIds } = reference
  await openReferencePage(page, `${deskUrl}/`)
  await expectShell(page, golden, "inbox")
  await waitForInboxRows(page, waitingIds)
  expect(await rendered(page, () => readSelectedId(page), matches(waitingIds[0]))).toBe(waitingIds[0])
  await page.keyboard.press("j")
  expect(await rendered(page, () => readSelectedId(page), matches(waitingIds[1]))).toBe(waitingIds[1])
  expect(waitingIds.indexOf(await readSelectedId(page) ?? "")).toBe(golden.inbox.selectedIndexAfterJ)
  const selectedRow = await readRow(page, waitingIds[1] ?? "")
  expect({ title: selectedRow.title, question: selectedRow.question }).toEqual(golden.inbox.selectedAfterJ)
  const preview = await readPreview(page)
  expect({ title: preview.title, question: preview.question }).toEqual(golden.inbox.preview)
  const listBox = await page.locator(LIST_SELECTOR).boundingBox()
  const previewBox = await page.locator('section[aria-label="Előnézet"]').boundingBox()
  expect(listBox).not.toBeNull()
  expect(previewBox).not.toBeNull()
  if (listBox !== null && previewBox !== null) {
    expect(previewBox.x).toBeGreaterThan(listBox.x)
    expect(previewBox.width).toBeGreaterThan(0)
  }
  await expect(page.locator('[data-slot="resizable-panel"]')).toHaveCount(2)
  await expect(page.getByLabel("A lista és az előnézet méretezése")).toBeVisible()
  await captureReference(page, testInfo, "app-inbox.png", golden)
})

test("reference: decisions layout and toolbar at the reference viewport", async ({ page, reference }, testInfo) => {
  const { deskUrl, golden } = reference
  await openReferencePage(page, `${deskUrl}/?screen=decisions`)
  await expectShell(page, golden, "decisions")
  await expect(page.getByRole("region", { name: golden.decisions.sectionLabel })).toBeVisible()
  expect(golden.decisions.columns[4]).toBe("Session")
  expect(await readColumnLabels(page)).toEqual(golden.decisions.columns.with(4, "Munkamenet"))
  expect(await rendered(page, async () => (await readDecisionRows(page)).length, matches(golden.decisions.rowCount))).toBe(golden.decisions.rowCount)
  await expect(page.getByPlaceholder(golden.decisions.toolbar.searchPlaceholder)).toBeVisible()
  await expect(page.getByLabel(golden.decisions.toolbar.issueLabel)).toBeVisible()
  const outcomeGroup = page.getByRole("group", { name: golden.decisions.toolbar.outcomeGroup })
  await expect(outcomeGroup).toBeVisible()
  for (const label of golden.decisions.toolbar.outcomes) {
    await expect(outcomeGroup.getByText(label, { exact: true })).toBeVisible()
  }
  await captureReference(page, testInfo, "app-decisions.png", golden)
})

test("reference: submission groups and cards at the reference viewport", async ({ page, reference }, testInfo) => {
  const { deskUrl, golden } = reference
  await openReferencePage(page, `${deskUrl}/?screen=submissions`)
  await expectShell(page, golden, "submissions")
  const submissions = page.getByRole("region", { name: golden.submissions.heading })
  await expect(submissions).toBeVisible()
  await expect(submissions.getByRole("heading", { level: 1, name: golden.submissions.heading, exact: true })).toBeVisible()
  expect(await submissions.locator("h2").allInnerTexts()).toEqual(golden.submissions.groupHeadings)
  await expect(submissions.locator('[data-slot="card"]')).toHaveCount(golden.submissions.cardCount)
  await captureReference(page, testInfo, "app-submissions.png", golden)
})
