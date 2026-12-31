import { probeBase } from "../arrival-notification/config.ts"
import { mkdtemp, rm } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { expect, test, type Page } from "@playwright/test"
import { pinTheme } from "@easter-review-desk/browser-harness/browser/pinned-theme"
import { Schema } from "effect"
import { startService } from "@easter-review-desk/browser-harness/browser-harness"
import { receivePage } from "../../../../scripts/browser/receive-page.mts"
import { captureRecovered, captureSynchronized, viewport } from "./evidence.ts"
import { batch, copy, picture, sendReview, sendSubmission } from "./intake.ts"

const serviceUrl = Schema.decodeUnknownSync(Schema.Struct({ url: Schema.String }))
const decisionIdentity = Schema.decodeUnknownSync(Schema.Struct({ id: Schema.String }))
const markIdentity = Schema.decodeUnknownSync(Schema.Struct({ id: Schema.String }))
const baseline = ["review-checkout", "review-initial"]
const decisionNote = "The payment step is clear."
const commentNote = "Check the mobile checkout too."
const markNote = "Keep the button inside the column."
const pictureNote = "Allow more space for the label."
const offlineNote = "The small viewport still needs a check."

function row(page: Page, id: string) {
  return page.locator(`[data-review="${id}"]`)
}

async function openProbe(page: Page, url: string, dist: string, label: string) {
  await page.route(`${url}${probeBase}index.html?*`, (route) => route.fulfill({ path: join(dist, "index.html") }))
  await page.route(`${url}${probeBase}assets/*`, (route) =>
    route.fulfill({ path: join(dist, "assets", new URL(route.request().url()).pathname.split("/").at(-1) ?? "") }))
  const both = Promise.withResolvers<undefined>()
  let eventRequests = 0
  await page.route(`${url}/api/events`, async (route) => {
    eventRequests += 1
    if (eventRequests === 2) both.resolve(undefined)
    await route.continue()
  })
  await page.goto(`${url}${probeBase}index.html?desk=${label}`)
  await expect(page.getByRole("status")).toHaveText("2 reviews · 1 decision")
  await both.promise
  expect(eventRequests).toBe(2)
}

async function save(page: Page, button: string, path: string, text: string, status = 200): Promise<unknown> {
  const note = page.getByRole("textbox")
  await note.fill(text)
  const response = page.waitForResponse((response) =>
    new URL(response.url()).pathname === path && response.request().method() !== "GET")
  await page.getByRole("button", { name: button }).click()
  const saved = await response
  expect(saved.status(), await saved.text()).toBe(status)
  await expect(note).toBeEnabled()
  await expect(note).toHaveValue(status === 200 ? "" : text)
  return saved.json()
}

async function saveDecision(page: Page, url: string, path: string): Promise<unknown> {
  const entered = Promise.withResolvers<undefined>()
  const release = Promise.withResolvers<undefined>()
  await page.route(url + path, async (route) => {
    entered.resolve(undefined)
    await release.promise
    await route.continue()
  }, { times: 1 })
  const saving = save(page, "Save decision", path, decisionNote)
  try {
    await Promise.race([entered.promise, saving])
    await expect(page.getByRole("textbox")).toBeDisabled()
    for (const control of await page.getByRole("button").all()) await expect(control).toBeDisabled()
  } finally {
    release.resolve(undefined)
    await saving
  }
  return saving
}

test("keeps two Chrome desks synchronized through typed writes, refusal, reload and snapshot recovery", async ({ browser }) => {
  const folder = await mkdtemp(join(tmpdir(), "live-desk-"))
  try {
    const dist = await receivePage("live-state", folder)
    const service = await startService("apps/server/test/events/browser.ts")
    try {
      const { url } = serviceUrl(service.line)
      const firstContext = await browser.newContext({ viewport })
      const secondContext = await browser.newContext({ viewport })
      try {
        await Promise.all([pinTheme(firstContext), pinTheme(secondContext)])
        const first = await firstContext.newPage()
        const second = await secondContext.newPage()
        const desks = [first, second]
        await Promise.all([openProbe(first, url, dist, "A"), openProbe(second, url, dist, "B")])
        const src = await picture(first)
        const copyId = await sendReview(first, url, copy)
        const batchId = await sendReview(second, url, batch, src)
        const submissionId = await sendSubmission(first, url, src)
        for (const desk of desks) {
          await expect(desk.locator("tbody th")).toHaveText([...baseline, copyId, batchId].sort())
          await expect(row(desk, copyId).getByRole("cell").first()).toHaveText(copy.sessionId)
          await expect(row(desk, batchId).getByRole("cell").first()).toHaveText(batch.sessionId)
          await expect(desk.getByRole("list", { name: "Submissions" }).getByRole("listitem")).toHaveText(submissionId)
        }

        const copyPath = `/api/reviews/${copyId}`
        const batchPath = `/api/reviews/${batchId}`
        const assignment = `/api/submissions/${submissionId}/assignment`
        const savedDecision = await saveDecision(first, url, `${copyPath}/decisions`)
        const decision = decisionIdentity(savedDecision)
        expect(savedDecision).toMatchObject({ reviewId: copyId, outcome: "accepted", note: decisionNote })
        await save(first, "Save comment", `${batchPath}/comments`, commentNote)
        const mark = markIdentity(await save(first, "Save mark", `${batchPath}/markers`, markNote))
        await save(first, "Save picture verdict", `${batchPath}/frames/checkout`, pictureNote)
        await save(first, "Assign submission", assignment, batch.sessionId)

        async function expectDesk(desk: Page, comments: readonly string[], submissionSession = batch.sessionId) {
          await expect(desk.locator("tbody th")).toHaveText([...baseline, copyId, batchId].sort())
          await expect(desk.getByRole("status")).toHaveText("4 reviews · 2 decisions")
          await expect(row(desk, copyId).getByRole("cell")).toHaveText([
            copy.sessionId, "decided", `${decision.id} · accepted · ${decisionNote}`, "", "", "",
          ])
          await expect(row(desk, batchId).getByRole("cell")).toHaveText([
            batch.sessionId, "waiting-user", "", comments.map((note) => `user · ${note}`).join(""),
            `${mark.id} · checkout · user · ${markNote} · 0, 0, 1, 1`, `checkout · change · ${pictureNote}`,
          ])
          await expect(desk.getByRole("list", { name: "Submissions" }).getByRole("listitem")).toHaveText(`${submissionId} · ${submissionSession} · DESK`)
        }

        for (const desk of desks) await expectDesk(desk, [commentNote])
        await captureSynchronized(first, second)

        const disconnected = second.waitForEvent("requestfailed", {
          predicate: (request) => new URL(request.url()).pathname === "/api/events",
        })
        await secondContext.setOffline(true)
        await disconnected
        await save(first, "Save comment", `${batchPath}/comments`, offlineNote)
        await expectDesk(first, [commentNote, offlineNote])
        await expectDesk(second, [commentNote])
        const freshStream = second.waitForResponse((response) =>
          new URL(response.url()).pathname === "/api/events" && response.status() === 200)
        await secondContext.setOffline(false)
        await freshStream
        await expectDesk(second, [commentNote, offlineNote])
        await captureRecovered(second)

        const errorToast = first.locator('[data-slot="toast"][data-type="error"]')
        const reassigned = await save(first, "Assign submission", assignment, "other-session")
        expect(reassigned).toMatchObject({ id: submissionId, sessionId: "other-session", issueKey: "DESK" })
        await expect(errorToast).toHaveCount(0)
        for (const desk of desks) await expectDesk(desk, [commentNote, offlineNote], "other-session")

        const refusedDecision = await save(first, "Save decision", `${copyPath}/decisions`, "A replacement draft.", 409)
        expect(refusedDecision).toStrictEqual({ _tag: "Refused", reason: "status" })
        await expect(errorToast.getByText("A tétel jelenlegi állapotában ez a művelet nem végezhető el.", { exact: true })).toBeVisible()
        for (const desk of desks) await expectDesk(desk, [commentNote, offlineNote], "other-session")
        await second.reload()
        await expectDesk(second, [commentNote, offlineNote], "other-session")
      } finally {
        await Promise.all([firstContext.close(), secondContext.close()])
      }
    } finally {
      await service.stop()
    }
  } finally {
    await rm(folder, { recursive: true, force: true })
  }
})
