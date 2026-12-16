import { expect, type BrowserContext, type Page, type TestInfo } from "@playwright/test"
import { postDecision, submitSample, uploadReview } from "./api.ts"
import { acceptOption, png, singleItem, textItem } from "./fixtures.ts"
import { deskTest } from "./harness.ts"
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

const test = deskTest()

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

async function openReferencePage(page: Page, url: string, golden: ReferenceGolden): Promise<void> {
  await page.emulateMedia({ colorScheme: "light" })
  await page.setViewportSize({ width: golden.viewport.width, height: golden.viewport.height })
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

test("reference: checks the shell, inbox J preview, decisions and submissions layout at the reference viewport", async ({
  browser,
  deskUrl,
}, testInfo) => {
  const golden = await loadReferenceGolden()
  const { waitingIds } = await seedReferenceState(deskUrl, golden)
  const context: BrowserContext = await browser.newContext({
    viewport: { width: golden.viewport.width, height: golden.viewport.height },
    deviceScaleFactor: golden.viewport.deviceScaleFactor,
    colorScheme: "light",
    locale: "hu-HU",
    timezoneId: "Europe/Budapest",
  })
  const page = await context.newPage()
  try {
    await openReferencePage(page, `${deskUrl}/`, golden)
    await expectShell(page, golden, "inbox")
    await waitForInboxRows(page, waitingIds)
    await expect.poll(() => readSelectedId(page)).toBe(waitingIds[0])
    await page.keyboard.press("j")
    await expect.poll(() => readSelectedId(page)).toBe(waitingIds[1])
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

    await openReferencePage(page, `${deskUrl}/?screen=decisions`, golden)
    await expectShell(page, golden, "decisions")
    await expect(page.getByRole("region", { name: golden.decisions.sectionLabel })).toBeVisible()
    expect(await readColumnLabels(page)).toEqual(golden.decisions.columns)
    await expect.poll(async () => (await readDecisionRows(page)).length).toBe(golden.decisions.rowCount)
    await expect(page.getByPlaceholder(golden.decisions.toolbar.searchPlaceholder)).toBeVisible()
    await expect(page.getByLabel(golden.decisions.toolbar.issueLabel)).toBeVisible()
    const outcomeGroup = page.getByRole("group", { name: golden.decisions.toolbar.outcomeGroup })
    await expect(outcomeGroup).toBeVisible()
    for (const label of golden.decisions.toolbar.outcomes) {
      await expect(outcomeGroup.getByText(label, { exact: true })).toBeVisible()
    }
    await captureReference(page, testInfo, "app-decisions.png", golden)

    await openReferencePage(page, `${deskUrl}/?screen=submissions`, golden)
    await expectShell(page, golden, "submissions")
    const submissions = page.getByRole("region", { name: golden.submissions.heading })
    await expect(submissions).toBeVisible()
    await expect(submissions.getByRole("heading", { level: 1, name: golden.submissions.heading, exact: true })).toBeVisible()
    expect(await submissions.locator("h2").allInnerTexts()).toEqual(golden.submissions.groupHeadings)
    await expect(submissions.locator('[data-slot="card"]')).toHaveCount(golden.submissions.cardCount)
    await captureReference(page, testInfo, "app-submissions.png", golden)
  } finally {
    await page.close()
    await context.close()
  }
})
