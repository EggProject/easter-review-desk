import { openEvents } from "../live-page-submit/event-log.ts"
import { matches, rendered } from "@easter-review-desk/browser-harness/browser/rendered"
import { join } from "node:path"
import { SnapshotResponse } from "@easter-review-desk/http-contract/reviews/responses"
import { expect, type Page } from "@playwright/test"
import { Schema } from "effect"
import { archive, pair, text, widthWarning } from "@easter-review-desk/test-fixtures/server/mcp/tools/review-send/samples"
import { readDecisionDetail, readDeskReviews, setClock, sha256 } from "@easter-review-desk/test-fixtures/browser/app-routes/api"
import { png } from "../app-routes/fixtures.ts"
import { deskTest } from "../app-routes/harness.ts"
import { waitingBadge } from "../arrival-notification/desk.ts"
import { capture, sendReview } from "./desk.ts"

const test = deskTest()
const readSnapshot = Schema.decodeUnknownSync(SnapshotResponse)
const summary = "a gomb 1280-on a kártyán belül van"

function title(page: Page, name: string) {
  return page.getByRole("heading", { name, exact: true, level: 1 })
}

test("follows the returned URL in headed Chrome, then preserves the view and focus while the counter grows", async ({ deskUrl, page, context }, info) => {
  const foreground = await context.newPage()
  await page.goto(deskUrl)
  await expect(waitingBadge(page)).toHaveText("0")
  const folder = info.outputPath(".")
  const { input } = await pair(folder)
  const first = await sendReview(deskUrl, input)
  expect(first).toMatchObject({ round: 1, delivery: "neither", warnings: ["Permission was not requested."] })
  expect(first.id).not.toBe("")
  const firstUrl = first.url
  await page.goto(firstUrl)
  await expect(page).toHaveURL(firstUrl)
  // Chromium drops the focus emulation override on navigation, so it is turned off after the last one.
  await (await context.newCDPSession(page)).send("Emulation.setFocusEmulationEnabled", { enabled: false })
  await expect(title(page, input.title)).toBeVisible()
  await expect(page.getByRole("group", { name: "Szélesség" })).toBeVisible()
  await expect(page.getByText("Szélesség eltér")).toHaveCount(0)
  await expect(waitingBadge(page)).toHaveText("1")
  await capture(page, "send-opened.png")

  await foreground.goto("about:blank")
  await (await foreground.context().newCDPSession(foreground)).send("Emulation.setFocusEmulationEnabled", { enabled: false })
  await foreground.bringToFront()
  expect(await rendered(page, () => page.evaluate(() => document.hasFocus()), matches(false))).toBe(false)
  const second = await sendReview(deskUrl, text)
  expect(second.id).not.toBe(first.id)
  expect(second.round).toBe(1)
  expect(second).toMatchObject({ delivery: "neither", warnings: ["Permission was not requested."] })
  await expect(waitingBadge(page)).toHaveText("2")
  await expect(page).toHaveURL(firstUrl)
  await expect(title(page, input.title)).toBeVisible()
  expect(await page.evaluate(() => document.hasFocus())).toBe(false)
  expect(await foreground.evaluate(() => document.hasFocus())).toBe(true)
  await capture(page, "send-live-counter.png")
})

test("shows the measured width warning only at the mismatched picture width", async ({ deskUrl, page }, info) => {
  await page.goto(deskUrl)
  await expect(waitingBadge(page)).toHaveText("0")
  const folder = info.outputPath(".")
  const { input } = await pair(folder, true)
  const result = await sendReview(deskUrl, input)
  await page.goto(result.url)
  expect(result).toMatchObject({ round: 1, delivery: "neither", warnings: [widthWarning, "Permission was not requested."] })
  const widths = page.getByRole("group", { name: "Szélesség" })
  await expect(widths).toBeVisible()
  await expect(page.getByRole("group", { name: "Nézet" })).toBeVisible()
  await widths.getByRole("button", { name: "320 px" }).click()
  await expect(page.getByText("Szélesség eltér", { exact: true })).toBeVisible()
  await expect(page.getByText("Jelölt szélesség: 320, mért szélesség: 400", { exact: false })).toBeVisible()
  await capture(page, "send-width-warning.png")
  await widths.getByRole("button", { name: "390 px" }).click()
  await expect(page.getByText("Szélesség eltér", { exact: true })).toHaveCount(0)
})

test("keeps the first browser decision, its note and media when a HTTP correction reopens the same review", async ({ deskUrl, page }, info) => {
  await page.goto(deskUrl)
  await expect(waitingBadge(page)).toHaveText("0")
  const folder = info.outputPath(".")
  const { input, files } = await pair(folder)
  const original = await sendReview(deskUrl, input)
  await page.goto(original.url)
  await expect(title(page, input.title)).toBeVisible()
  const note = "A gomb maradjon a kártyán belül."
  const decisionRequest = page.waitForResponse((response) =>
    response.request().method() === "POST" && response.url().endsWith(`/api/reviews/${original.id}/decisions`))
  await page.getByLabel("Megjegyzés vagy kért változtatás").fill(note)
  await page.getByRole("button", { name: "Elfogadom változtatással" }).click()
  const decision = await decisionRequest
  expect(decision.ok()).toBe(true)
  const { decisionId } = readSnapshot(await (await fetch(`${deskUrl}/api/reviews/${original.id}`)).json())
  if (decisionId === undefined) throw new Error("Expected the browser decision to be persisted")
  const previous = await readDecisionDetail(deskUrl, decisionId)
  const member = "uj/1280.png"
  const originalImage = files.find(({ name }) => name === member)
  if (originalImage === undefined) throw new Error(`Missing original member ${member}`)
  const correctedBytes = await png(1280, 205)
  const upload = join(folder, "correction.zip")
  await archive(upload, files.map((file) => file.name === member ? { ...file, bytes: correctedBytes } : file))
  const commits = await openEvents(deskUrl)
  const correction = sendReview(deskUrl, { ...input, upload, review_id: original.id, summary })
  try {
    await commits.received(2)
    expect((await readDeskReviews(deskUrl)).find(({ id }) => id === original.id)?.rounds.length).toBe(2)
  } finally {
    await commits.close()
  }
  await setClock(deskUrl, "2026-12-11T20:30:02.000Z")
  expect(await correction).toMatchObject({ id: original.id, round: 2 })
  const [persisted, archived] = await Promise.all([
    fetch(`${deskUrl}/api/reviews/${original.id}`).then(async (response) => readSnapshot(await response.json())),
    readDecisionDetail(deskUrl, decisionId),
  ])
  expect(persisted.rounds.at(-1)).toMatchObject({ n: 2, summary })
  expect(persisted.rounds[0]).toMatchObject({ n: 1, outcome: "accepted-with-changes", note })
  expect(persisted.status).toBe("waiting-user")
  expect(archived).toEqual(previous)
  expect(archived.decision).toMatchObject({ id: decisionId, note })
  const shots = archived.round.sides?.flatMap(({ shots }) => shots) ?? []
  async function mediaHash(src: string) {
    const media = await fetch(new URL(src, deskUrl))
    expect(media.ok).toBe(true)
    return sha256(new Uint8Array(await media.arrayBuffer()))
  }
  await Promise.all(shots.map(async (image) => {
    const sample = files.find(({ name }) => image.id.endsWith(`/${name}`))
    if (sample === undefined) throw new Error(`Unexpected archived file ${image.id}`)
    expect(await mediaHash(image.src)).toBe(sha256(sample.bytes))
  }))
  expect(shots).toHaveLength(10)
  const correctedImage = "sides" in persisted
    ? persisted.sides.flatMap(({ shots }) => shots).find(({ id }) => id.endsWith(`/${member}`))
    : undefined
  if (correctedImage === undefined) throw new Error(`Missing corrected member ${member}`)
  const correctedHash = await mediaHash(correctedImage.src)
  expect(correctedHash).toBe(sha256(correctedBytes))
  expect(correctedHash).not.toBe(sha256(originalImage.bytes))
  await page.getByRole("button", { name: "Várakozók", exact: true })
    .and(page.locator('[data-sidebar="menu-button"]')).click()
  await expect(page.locator(`#inbox-row-${original.id}`)).toBeVisible()
})
