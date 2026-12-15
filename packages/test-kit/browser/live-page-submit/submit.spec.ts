import { spawnSync } from "node:child_process"
import { createHash } from "node:crypto"
import { mkdtemp, rm } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { fileURLToPath } from "node:url"
import { Submission } from "@easter-review-desk-mcp/contract/domain/submission"
import { expect, test, type Locator, type Page } from "@playwright/test"
import { Schema } from "effect"
import { launchChromeWithExtension, type ChromeWithExtension } from "../../src/browser/extension-loader.ts"
import { buildConnectedScreen, openConnectedDesk } from "./connected.ts"
import { startCountedServer, type CountedServer } from "./counted-server.ts"
import { composeEvidence, pairShots, savePageEvidence } from "./evidence.ts"
import { openEvents, type EventLog } from "./event-log.ts"
import { readGolden, type LivePageSubmitGolden } from "./golden.ts"
import {
  chooseTarget,
  configureDesk,
  dragArea,
  markElement,
  prepareMarkingWindow,
  readMarks,
  startFixturePage,
  typeNote,
} from "./harness.ts"
import { readServiceInventory, readServiceSnapshot } from "./inventory.ts"
import { openPanel, type OpenedPanel } from "./panel.ts"
import { seedAssignedSubmission } from "./seed.ts"
import { startDeskService, type DeskService } from "./service.ts"

const product = fileURLToPath(new URL("../../../../docs/extension/product/", import.meta.url))
const extension = fileURLToPath(new URL("../../../../docs/extension/product/.output/chrome-mv3/", import.meta.url))
const fixtures = fileURLToPath(new URL(".", import.meta.url))
const decodeSubmission = Schema.decodeUnknownSync(Submission)
const secondNote = "az alma sorában rossz az ár"

test.setTimeout(180000)

test.beforeAll(() => {
  const build = spawnSync("bun", ["run", "build"], { cwd: product, stdio: "inherit" })
  if (build.error) throw build.error
  expect(build.status, "extension build exit code").toBe(0)
})

function screen(page: Page) {
  const unassigned = page.getByRole("region", { name: "Nem hozzárendelt", exact: true })
  const assigned = page.getByRole("region", { name: "Hozzárendelt", exact: true })
  const menu = page.getByRole("button", { name: "Beküldések", exact: true })
  const counter = menu.locator("..").locator('[data-slot="sidebar-menu-badge"]')
  return {
    unassigned,
    assigned,
    counter,
    async unassignedCount() {
      if ((await counter.count()) === 0) return 0
      return Number((await counter.first().textContent())?.trim() ?? "0")
    },
  }
}

function liveCards(group: Locator, title: string): Locator {
  return group.locator('[data-slot="card"]').filter({ hasText: title })
}

interface CardDetails {
  readonly badges: readonly string[]
  readonly url: string
  readonly figures: readonly {
    readonly note: string
    readonly src: string
    readonly naturalWidth: number
    readonly naturalHeight: number
    readonly frame: { readonly left: string; readonly top: string; readonly width: string; readonly height: string } | null
  }[]
}

async function cardDetails(card: Locator): Promise<CardDetails> {
  const figures = await Promise.all((await card.locator("figure").all()).map(async (figure) => ({
    note: await figure.locator("figcaption").textContent() ?? "",
    src: await figure.locator("img").getAttribute("src") ?? "",
    naturalWidth: await figure.locator("img").evaluate((image) => image instanceof HTMLImageElement ? image.naturalWidth : 0),
    naturalHeight: await figure.locator("img").evaluate((image) => image instanceof HTMLImageElement ? image.naturalHeight : 0),
    frame: await figure.locator('[aria-hidden="true"]').evaluate((element) => {
      if (!(element instanceof HTMLElement)) return null
      return {
        left: element.style.left,
        top: element.style.top,
        width: element.style.width,
        height: element.style.height,
      }
    }),
  })))
  return {
    badges: await card.locator('[data-slot="badge"]').allTextContents(),
    url: await card.getByText(/^http:\/\/127\.0\.0\.1:\d+\/index\.html$/).textContent() ?? "",
    figures,
  }
}

function sha256DataUrl(src: string): string {
  return createHash("sha256").update(Buffer.from(src.split(",")[1] ?? "", "base64")).digest("hex")
}

async function storedMediaHashes(context: ChromeWithExtension["context"], serviceUrl: string, submission: typeof Submission.Type): Promise<string[]> {
  return await Promise.all(submission.marks.map(async ({ picture }) => {
    const response = await context.request.get(`${serviceUrl}${picture.src}`)
    expect(response.status()).toBe(200)
    return createHash("sha256").update(await response.body()).digest("hex")
  }))
}

test("submits two marked notes unassigned and with both targets while the connected desk view updates without reload", async () => {
  const golden: LivePageSubmitGolden = await readGolden()
  expect(golden.viewport).toEqual({ width: 1440, height: 900, deviceScaleFactor: 2 })
  const folder = await mkdtemp(join(tmpdir(), "live-page-submit-"))
  let pageServer: CountedServer | undefined
  let decoyServer: CountedServer | undefined
  let service: DeskService | undefined
  let loaded: ChromeWithExtension | undefined
  let opened: OpenedPanel | undefined
  let deskPage: Page | undefined
  let events: EventLog | undefined
  try {
    pageServer = await startCountedServer(fixtures)
    decoyServer = await startCountedServer(fixtures)
    service = await startDeskService()
    const dist = await buildConnectedScreen(folder)
    loaded = await launchChromeWithExtension(extension, golden.viewport.deviceScaleFactor)
    await seedAssignedSubmission(loaded.context, service.url)
    await configureDesk(loaded.context, loaded.extensionId, service.url)

    deskPage = await loaded.context.newPage()
    await deskPage.setViewportSize({ width: 1400, height: 1300 })
    await openConnectedDesk(deskPage, service.url, dist)
    await deskPage.evaluate(() => { Reflect.set(window, "__liveMarker", "same") })
    const desk = screen(deskPage)
    await expect(desk.assigned.locator('[data-slot="card"]')).toHaveCount(1)
    await expect(desk.unassigned.locator('[data-slot="card"]')).toHaveCount(0)
    expect(await desk.unassignedCount()).toBe(0)

    const { page, tabId } = await startFixturePage(loaded, pageServer.url)
    await page.evaluate((address) => { document.body.dataset.desksupplied = address }, decoyServer.url)
    expect(await page.evaluate(() => document.body.dataset.desksupplied)).toBe(decoyServer.url)
    const pageUrl = page.url()
    expect(await page.title()).toBe(golden.page.title)

    opened = await openPanel(loaded.context, loaded.extensionId, tabId)
    const panel = opened.panel
    await page.bringToFront()
    await expect.poll(() => panel.evaluate("document.body.innerText")).toContain(pageServer.url)
    await prepareMarkingWindow(page, panel, golden.viewport.width, golden.viewport.height, golden.viewport.deviceScaleFactor)
    await panel.clickText("Jelölés rajzolása")
    await expect.poll(() => panel.evaluate('document.querySelector(\'button[aria-pressed="true"]\')?.textContent ?? ""'))
      .toBe("Jelölés rajzolása")

    await markElement(page, panel, golden.page.markSelector, 1)
    await typeNote(panel, 0, golden.panel.note)
    expect((await readMarks(panel))[0]?.note).toBe(golden.panel.note)
    const panelText = await panel.evaluate("document.body.innerText")
    for (const expected of [
      golden.panel.title,
      golden.panel.markHeading,
      golden.panel.noteLabel,
      golden.panel.assignmentHeading,
      golden.panel.assignmentDescription,
      golden.panel.sessionLabel,
      golden.panel.issueLabel,
      golden.panel.unsetLabel,
      golden.panel.submitLabel,
    ]) {
      expect(panelText).toContain(expected)
    }
    await expect.poll(() => panel.evaluate('document.querySelector("#session-select")?.textContent?.trim() ?? ""'))
      .toBe(golden.panel.unsetLabel)
    await expect.poll(() => panel.evaluate('document.querySelector("#issue-select")?.textContent?.trim() ?? ""'))
      .toBe(golden.panel.unsetLabel)
    await expect.poll(async () => (await readMarks(panel)).length).toBe(1)
    const beforeSendPanel = await pairShots(page, panel)
    const panelSize = await panel.size()

    await dragArea(page, panel, "#apple", 2)
    await typeNote(panel, 1, secondNote)
    const previews = await readMarks(panel)
    expect(previews.map(({ note }) => note)).toEqual([golden.panel.note, secondNote])
    expect(previews.every(({ image }) => image)).toBe(true)

    events = await openEvents(service.url)
    await panel.clickText(golden.panel.submitLabel)
    await expect.poll(() => events?.events.length ?? 0).toBe(2)
    const creation = events.events[1]
    if (creation?.kind !== "submission") throw new Error("missing submission creation event")
    const first = creation.submission
    expect(first).toMatchObject({ pageUrl, pageTitle: golden.page.title, marks: [{ note: golden.panel.note }, { note: secondNote }] })
    expect(first.sessionId).toBeUndefined()
    expect(first.issueKey).toBeUndefined()
    expect(first.marks).toHaveLength(2)
    expect(await storedMediaHashes(loaded.context, service.url, first)).toEqual(previews.map(({ src }) => sha256DataUrl(src)))
    const storedFirst = (await readServiceSnapshot(service.url)).submissions.find(({ id }) => id === first.id)
    expect(storedFirst).toStrictEqual(first)

    await expect.poll(async () => desk.unassignedCount()).toBe(1)
    const unassignedCard = desk.unassigned.locator('[data-slot="card"]')
    await expect(unassignedCard).toHaveCount(1)
    const unassignedDetails = await cardDetails(unassignedCard)
    expect(unassignedDetails.url).toBe(pageUrl)
    expect(unassignedDetails.figures.map(({ note }) => note)).toEqual([golden.panel.note, secondNote])
    expect(unassignedDetails.figures.every(({ naturalWidth, naturalHeight, frame }) =>
      naturalWidth > 0 && naturalHeight > 0 && frame !== null)).toBe(true)
    expect(unassignedDetails.badges).toEqual([])
    await savePageEvidence(deskPage, "live-unassigned.png")

    const assignedResponse = await loaded.context.request.patch(
      `${service.url}/api/submissions/${first.id}/assignment`,
      { data: { sessionId: "s-coord", issueKey: "SHOP-101" } },
    )
    expect(assignedResponse.status()).toBe(200)
    expect(decodeSubmission(await assignedResponse.json())).toMatchObject({
      id: first.id, sessionId: "s-coord", issueKey: "SHOP-101",
    })
    await expect.poll(() => events?.events.length ?? 0).toBe(3)
    const assignedEvent = events.events[2]
    if (assignedEvent?.kind !== "submission") throw new Error("missing assignment event")
    expect(assignedEvent.submission).toMatchObject({ id: first.id, sessionId: "s-coord", issueKey: "SHOP-101" })

    await expect.poll(async () => desk.unassignedCount()).toBe(0)
    await expect(desk.unassigned.locator('[data-slot="card"]')).toHaveCount(0)
    const assignedLive = liveCards(desk.assigned, golden.page.title)
    await expect(assignedLive).toHaveCount(1)
    const assignedDetails = await cardDetails(assignedLive)
    expect(assignedDetails.badges).toEqual(["s-coord", "SHOP-101"])
    expect(assignedDetails.url).toBe(pageUrl)
    expect(assignedDetails.figures.map(({ note }) => note)).toEqual([golden.panel.note, secondNote])
    expect(assignedDetails.figures.map(({ naturalWidth, naturalHeight, frame }) => ({ naturalWidth, naturalHeight, frame })))
      .toEqual(unassignedDetails.figures.map(({ naturalWidth, naturalHeight, frame }) => ({ naturalWidth, naturalHeight, frame })))
    await savePageEvidence(deskPage, "live-assigned.png")

    await expect.poll(() => panel.evaluate('document.querySelector(\'[data-slot="live-panel"]\')?.dataset.tabId ?? ""'))
      .toBe(String(tabId))
    await chooseTarget(panel, golden.panel.sessionLabel, "s-coord")
    await chooseTarget(panel, golden.panel.issueLabel, "SHOP-101")
    await expect.poll(() => panel.evaluate('document.querySelector("#session-select")?.textContent?.trim() ?? ""')).toBe("s-coord")
    await expect.poll(() => panel.evaluate('document.querySelector("#issue-select")?.textContent?.trim() ?? ""')).toBe("SHOP-101")
    await panel.clickText(golden.panel.submitLabel)
    await expect.poll(() => events?.events.length ?? 0).toBe(4)
    const secondEvent = events.events[3]
    if (secondEvent?.kind !== "submission") throw new Error("missing second submission event")
    const second = secondEvent.submission
    expect(second.id).not.toBe(first.id)
    expect(second).toMatchObject({
      pageUrl,
      pageTitle: golden.page.title,
      sessionId: "s-coord",
      issueKey: "SHOP-101",
      marks: [{ note: golden.panel.note }, { note: secondNote }],
    })
    expect(await storedMediaHashes(loaded.context, service.url, second)).toEqual(previews.map(({ src }) => sha256DataUrl(src)))
    expect(await desk.unassignedCount()).toBe(0)
    await expect(desk.unassigned.locator('[data-slot="card"]')).toHaveCount(0)
    await expect(liveCards(desk.assigned, golden.page.title)).toHaveCount(2)
    expect(await deskPage.evaluate(() => {
      const value: unknown = Reflect.get(window, "__liveMarker")
      return value
    })).toBe("same")

    const snapshot = await readServiceSnapshot(service.url)
    expect(snapshot.submissions.map(({ id }) => id).sort()).toEqual([first.id, second.id, ...snapshot.submissions.filter(({ id }) => id !== first.id && id !== second.id).map(({ id }) => id)].sort())
    expect(snapshot.submissions.find(({ id }) => id === second.id)).toStrictEqual(second)
    expect(snapshot.sessions.map(({ id }) => id)).toContain("s-coord")
    expect(snapshot.issues.map(({ key }) => key)).toContain("SHOP-101")

    await deskPage.reload()
    await expect(deskPage.getByRole("heading", { name: "Beküldések", exact: true })).toBeVisible()
    const persistedLive = liveCards(deskPage.getByRole("region", { name: "Hozzárendelt", exact: true }), golden.page.title)
    await expect(persistedLive).toHaveCount(2)
    for (const card of await persistedLive.all()) {
      expect(await card.locator('[data-slot="badge"]').allTextContents()).toEqual(["s-coord", "SHOP-101"])
      expect(await card.locator("figcaption").allTextContents()).toEqual([golden.panel.note, secondNote])
    }
    const inventory = await readServiceInventory(service.url)
    expect(inventory.ids).toHaveLength(3)
    expect(inventory.mediaHashes).toHaveLength(6)
    const beforeSend = await composeEvidence(loaded.context, beforeSendPanel, {
      width: golden.viewport.width,
      height: golden.viewport.height,
      panelWidth: panelSize.width,
      filename: "live-before-send.png",
    })
    expect(beforeSend.length).toBeGreaterThan(0)

    expect(decoyServer.requests).toEqual([])
    expect(pageServer.requests.filter(({ path }) => path.startsWith("/api"))).toEqual([])
  } finally {
    await events?.close()
    await opened?.close()
    await deskPage?.close().catch(() => undefined)
    await loaded?.close()
    await service?.stop()
    await decoyServer?.close()
    await pageServer?.close()
    await rm(folder, { recursive: true, force: true })
  }
})
