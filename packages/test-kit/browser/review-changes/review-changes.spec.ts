import { matches, rendered } from "../../src/browser/rendered.ts"
import { suite as scenario } from "./config.ts"
import { config } from "../../src/config.ts"
import { mkdir } from "node:fs/promises"
import { fileURLToPath } from "node:url"
import { CLIENT_CAPABILITIES_META_KEY, PROTOCOL_VERSION_META_KEY } from "@modelcontextprotocol/client"
import { expect, test } from "@playwright/test"
import { startService, type StartedService } from "../../src/browser/service.ts"
import { runWireProcess } from "../../src/stdio/wire-process.ts"
import { annotateCase, withdrawCase } from "./cases.ts"

const repoRoot = fileURLToPath(new URL("../../../../", import.meta.url))
const entry = fileURLToPath(new URL("../../../../packages/test-kit/src/stdio/feature-entry.ts", import.meta.url))
const feature = new URL("../../../../apps/mcp/test/tools/changes/feature.ts", import.meta.url).href
const evidence = new URL(`../../../../docs/evidence/${scenario.evidence}/`, import.meta.url)
const meta = { [PROTOCOL_VERSION_META_KEY]: "2026-07-28", [CLIENT_CAPABILITIES_META_KEY]: {} }

interface ServeLine {
  readonly url: string
}

function isServeLine(value: unknown): value is ServeLine {
  return typeof value === "object" && value !== null &&
    Object.entries(value).some(([key, field]) => key === "url" && typeof field === "string")
}

let service: StartedService | undefined
let deskUrl = ""

async function callTool(name: string, args: Record<string, unknown>): Promise<unknown> {
  let body: unknown
  const { stderr } = await runWireProcess({
    command: config.stdio.runner,
    args: [entry, "--server", deskUrl],
    cwd: repoRoot,
    env: {
      PATH: process.env.PATH,
      CLAUDE_CODE_SESSION_ID: "session-changes",
      STDIO_FEATURE_MODULE: feature,
      STDIO_PROJECT_ADDRESS: deskUrl,
      STDIO_FIXTURE_ADDRESS: deskUrl,
    },
  }, async (request) => {
    const response = await request("tools/call", { _meta: meta, name, arguments: args })
    if (!("result" in response)) throw new Error(JSON.stringify(response))
    const { _meta: metadata, resultType, ...payload } = response.result
    expect(resultType).toBe("complete")
    expect(metadata).toBeDefined()
    body = payload
  })
  expect(stderr).toBe("")
  return body
}

test.beforeEach(async () => {
  service = await startService("packages/test-kit/browser/review-changes/serve.ts")
  if (!isServeLine(service.line)) throw new Error(`unexpected serve line: ${JSON.stringify(service.line)}`)
  deskUrl = service.line.url
  await mkdir(fileURLToPath(evidence), { recursive: true })
})

test.afterEach(async () => {
  await service?.stop()
})

test("adds the agent mark and comment to the open picture pair without changing the round count", async ({ page }) => {
  await page.setViewportSize(config.browser.viewport)
  await page.goto(`${deskUrl}/?review=${encodeURIComponent(annotateCase.id)}`)
  await expect(page.getByRole("heading", { level: 1, name: annotateCase.title })).toBeVisible()
  await expect(page.getByTestId("image-shot")).toHaveCount(2)
  expect(await rendered(page, () => page.getByTestId("image-shot").evaluateAll((images) =>
    images.every((image) => image instanceof HTMLImageElement && image.naturalWidth > 0)), matches(true))).toBe(true)
  const roundsTab = page.getByRole("tab", { name: /^Körök \(/ })
  await expect(roundsTab).toHaveText("Körök (1)")
  await expect(page.getByRole("button", { name: /jelölés,/ })).toHaveCount(0)

  const reply = await callTool("review_annotate", {
    review_id: annotateCase.id, markers: [annotateCase.mark], comment: annotateCase.comment,
  })
  expect(reply).toStrictEqual({ content: [
    { type: "text", text: "Jelölés mentve." },
    { type: "text", text: "Megjegyzés mentve." },
  ] })

  const pictureFrame = page.locator('[data-testid="image-shot-frame"]').first()
  const markButton = pictureFrame.getByRole("button", { name: "1. jelölés, Régi", exact: true })
  await expect(markButton).toBeVisible()
  await expect(markButton).toHaveText("1")

  await expect(page.getByRole("heading", { name: "Jelölések", exact: true })).toBeVisible()
  const marks = page.getByRole("list", { name: "Jelölések", exact: true })
  const markRow = marks.getByRole("listitem").filter({ has: page.getByText(annotateCase.note, { exact: true }) })
  await expect(markRow).toHaveCount(1)
  await expect(markRow.getByText("Agent · Régi", { exact: true })).toBeVisible()
  await expect(markRow.getByText(annotateCase.note, { exact: true })).toBeVisible()

  await expect(page.getByRole("tab", { name: "Megjegyzések (1)", exact: true })).toBeVisible()
  await page.getByRole("tab", { name: "Megjegyzések (1)", exact: true }).click()
  const comments = page.getByRole("tabpanel", { name: "Megjegyzések (1)", exact: true })
  const comment = comments.getByText(annotateCase.comment, { exact: true })
  await expect(comment).toBeVisible()
  expect(await comment.textContent()).toBe(annotateCase.comment)

  await expect(roundsTab).toHaveText("Körök (1)")
  await roundsTab.click()
  await expect(page.getByText("1. kör", { exact: true })).toBeVisible()
  await expect(page.getByText(annotateCase.summary, { exact: true })).toBeVisible()

  await page.getByRole("tab", { name: "Döntés", exact: true }).click()
  await page.screenshot({ path: fileURLToPath(new URL("agent-annotation.png", evidence)), animations: config.rendering.animations })
})

test("withdraws the waiting review and keeps its decision and rounds readable in Chrome", async ({ page }) => {
  await page.setViewportSize(config.browser.viewport)
  await page.goto(`${deskUrl}/?review=${encodeURIComponent(withdrawCase.id)}`)
  await expect(page.getByRole("heading", { level: 1, name: withdrawCase.title })).toBeVisible()
  expect(await rendered(page, () => page.getByTestId("image-shot").first()
    .evaluate((image: HTMLImageElement) => image.naturalWidth), matches(480))).toBe(480)
  await expect(page.getByRole("tab", { name: "Körök (2)", exact: true })).toBeVisible()
  await page.getByRole("tab", { name: "Körök (2)", exact: true }).click()
  await expect(page.getByText("1. kör", { exact: true })).toBeVisible()
  await expect(page.getByText("2. kör", { exact: true })).toBeVisible()

  await page.getByRole("navigation", { name: "Útvonal" }).getByRole("button", { name: "Várakozók", exact: true }).click()
  const inbox = page.getByRole("region", { name: "Várakozók" })
  await expect(inbox).toBeVisible()
  const withdrawnRow = inbox.locator(`#inbox-row-${withdrawCase.id}`)
  await expect(withdrawnRow).toBeVisible()

  const reply = await callTool("review_withdraw", {
    review_id: withdrawCase.id, reason: withdrawCase.reason,
  })
  expect(reply).toStrictEqual({ content: [{ type: "text", text: "Tétel visszavonva." }] })
  await expect(withdrawnRow).toHaveCount(0)

  await page.getByRole("button", { name: "Döntések", exact: true }).click()
  await expect(page.getByRole("region", { name: "Döntések" })).toBeVisible()
  const openDetail = page.getByRole("button", { name: `${withdrawCase.decisionId} részletei`, exact: true })
  await expect(openDetail).toBeVisible()
  await openDetail.click()
  const detail = page.getByRole("dialog", { name: "Döntés részletei" })
  for (const expected of [
    withdrawCase.decisionOutcomeLabel,
    withdrawCase.decisionNote,
    withdrawCase.title,
    withdrawCase.round1Question,
  ]) {
    await expect(detail.getByText(expected, { exact: true })).toBeVisible()
  }
  await expect(detail.getByText(withdrawCase.round2Question, { exact: true })).toHaveCount(0)
  const archived = detail.getByRole("img", { name: "390 px széles képernyőkép" })
  await expect(archived).toBeVisible()
  expect(await rendered(archived, () => archived.evaluate((image: HTMLImageElement) => image.naturalWidth), matches(390))).toBe(390)

  await detail.getByRole("button", { name: "Tétel megnyitása" }).click()
  await expect(page.getByRole("heading", { level: 1, name: withdrawCase.title })).toBeVisible()
  const roundsTab = page.getByRole("tab", { name: "Körök (2)", exact: true })
  await expect(roundsTab).toBeVisible()
  await roundsTab.click()
  const rounds = page.getByRole("tabpanel", { name: "Körök (2)", exact: true })
  const first = rounds.getByRole("listitem").filter({ has: page.getByText("1. kör", { exact: true }) })
  const second = rounds.getByRole("listitem").filter({ has: page.getByText("2. kör", { exact: true }) })
  for (const expected of [withdrawCase.round1Summary, withdrawCase.decisionOutcomeLabel, withdrawCase.decisionNote]) {
    await expect(first.getByText(expected, { exact: true })).toBeVisible()
  }
  await expect(second.getByText(withdrawCase.round2Summary, { exact: true })).toBeVisible()
  await expect(second.getByText(withdrawCase.decisionNote, { exact: true })).toHaveCount(0)
  await page.screenshot({ path: fileURLToPath(new URL("withdrawn-history.png", evidence)), animations: config.rendering.animations })
})
