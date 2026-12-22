import { authenticate } from "../../src/browser/login.ts"
import { contains, rendered, matches, withRelease } from "../../src/browser/rendered.ts"
import { assignmentUrl } from "../submissions/assignment.ts"
import { product, extension } from "../live-page-marks/config.ts"
import { submissionsRoutes } from "@easter-review-desk/contract/http/submissions/group"
import { config } from "../../src/config.ts"
import { evidenceUrl, suite, viewport } from "./config.ts"
import { prebuiltExtension } from "../../../../scripts/browser/extension.ts"
import { createHash } from "node:crypto"
import { mkdtemp, rm } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { fileURLToPath } from "node:url"
import { inspect } from "node:util"
import { Submission } from "@easter-review-desk/contract/domain/submission"
import { expect, type Locator, type Page } from "@playwright/test"
import { test, pinChrome } from "../../src/browser/pinned-theme.ts"
import { Schema } from "effect"
import type { ChromeWithExtension } from "../../src/browser/extension-loader.ts"
import { buildConnectedScreen, openConnectedDesk } from "./connected.ts"
import { startCountedServer, type CountedServer } from "./counted-server.ts"
import { checkDelayedCapture } from "./delayed-capture.ts"
import { launchDockedWindow } from "./docked-window.ts"
import { savePageEvidence } from "./evidence.ts"
import { openEvents } from "./event-log.ts"
import { readGolden, type LivePageSubmitGolden } from "./golden.ts"
import {
  chooseTarget,
  configureDesk,
  dragArea,
  expectEmptyDraft,
  markElement,
  readMarks,
  startFixturePage,
  typeNote,
} from "./harness.ts"
import { readServiceInventory, readServiceSnapshot } from "./inventory.ts"
import { openPanel, type Panel } from "./panel.ts"
import { seedAssignedSubmission } from "./seed.ts"
import { joinDeskAndChrome, startProductionDesk, type DeskService } from "./service.ts"
import { expectTheme } from "./theme.ts"

const fixtures = fileURLToPath(new URL("../live-page-marks/", import.meta.url))
const decodeSubmission = Schema.decodeUnknownSync(Submission)
const secondNote = "az alma sorában rossz az ár"

function checkBuild() {
  const build = prebuiltExtension(product)
  expect(build.status, "extension build exit code").toBe(0)
}

function screen(page: Page) {
  const unassigned = page.getByRole("region", { name: "Nem hozzárendelt", exact: true })
  const assigned = page.getByRole("region", { name: "Hozzárendelt", exact: true })
  const menu = page.getByRole("button", { name: "Beküldések", exact: true })
  const counter = menu.locator("..").locator('[data-slot="sidebar-menu-badge"]')
  return {
    unassigned,
    assigned,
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

async function cardDetails(card: Locator, expectedUrl: string): Promise<CardDetails> {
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
    url: await card.getByText(expectedUrl, { exact: true }).textContent() ?? "",
    figures,
  }
}

function sha256DataUrl(src: string): string {
  return createHash("sha256").update(Buffer.from(src.split(",")[1] ?? "", "base64")).digest("hex")
}

async function mediaHashes(context: ChromeWithExtension["context"], serviceUrl: string, sources: readonly string[]): Promise<string[]> {
  return await Promise.all(sources.map(async (src) => {
    const response = await context.request.get(new URL(src, serviceUrl).href)
    expect(response.status()).toBe(200)
    return createHash("sha256").update(await response.body()).digest("hex")
  }))
}

declare const chrome: {
  tabs: { captureVisibleTab(windowId: number, options: { format: "png" }): Promise<string> }
}

interface Installation {
  readonly golden: LivePageSubmitGolden
  readonly pageServer: CountedServer
  readonly dist: string
  readonly service: Awaited<ReturnType<typeof startProductionDesk>>
  readonly docked: Awaited<ReturnType<typeof launchDockedWindow>>
}

async function install({}: object, use: (installation: Installation) => Promise<void>) {
  checkBuild()
  const golden: LivePageSubmitGolden = await readGolden()
  expect(golden.viewport).toEqual({ width: 1440, height: 900, deviceScaleFactor: 2 })
  const folder = await mkdtemp(join(tmpdir(), "live-page-submit-"))
  let pageServer: CountedServer | undefined
  let service: DeskService | undefined
  let loaded: ChromeWithExtension | undefined
  const errors: unknown[] = []
  try {
    pageServer = await startCountedServer(fixtures)
    const dist = await buildConnectedScreen(folder)
    const { loaded: docked, service: production } = await joinDeskAndChrome(
      startProductionDesk(),
      launchDockedWindow(folder, extension, golden.viewport.width, golden.viewport.height, golden.viewport.deviceScaleFactor),
    )
    loaded = docked
    service = production
    await pinChrome(loaded)
    await authenticate(loaded.context, service.url)
    const account = await docked.context.newPage()
    await withRelease(async () => {
      await account.goto(production.url)
      await account.getByRole("button", { name: "Fiók" }).click()
      await account.getByLabel("Kulcs neve").fill("Chrome")
      await account.getByRole("button", { name: "Kulcs létrehozása" }).click()
      const key = await account.getByLabel("Új API-kulcs").inputValue()
      expect(key).not.toBe("")
      await configureDesk(docked.context, docked.extensionId, production.url, key)
    }, () => account.close())
    await use({ golden, dist, pageServer, service: production, docked })
  } catch (error) {
    errors.push(error)
  }
  const cleanup = await Promise.allSettled([
    loaded?.close(), service?.stop(),
    pageServer?.close(),
  ])
  for (const result of cleanup) {
    if (result.status === "rejected") errors.push(result.reason)
  }
  try {
    await rm(join(folder, suite.profile), { recursive: true, force: true, maxRetries: suite.profileRetries })
  } catch (error) {
    errors.push(error)
  }
  try {
    await rm(folder, { recursive: true, force: true })
  } catch (error) {
    errors.push(error)
  }
  if (errors.length === 1) throw errors[0]
  if (errors.length > 1) {
    const detail = errors.map((error) => error instanceof Error ? error.message : inspect(error)).join("\n")
    throw new AggregateError(errors, `Live page submission or cleanup failed: ${detail}`, { cause: errors[0] })
  }
}

// Separate worker fixtures keep each server, data store and Chrome profile private.
const drafts = test.extend<object, { draftDesk: Installation }>({
  draftDesk: [install, { scope: "worker" }],
})
const submissions = test.extend<object, { submissionDesk: Installation }>({
  submissionDesk: [install, { scope: "worker" }],
})

async function openWorkspace({ golden, pageServer, dist, service, docked }: Installation, deskPage: Page) {
  await authenticate(deskPage.context(), service.url)
  await deskPage.setViewportSize(viewport)
  await openConnectedDesk(deskPage, service.url, dist)
  expect(await deskPage.evaluate(() => ({ width: innerWidth, height: innerHeight, dpr: devicePixelRatio })))
    .toEqual({ ...viewport, dpr: config.browser.deviceScaleFactor })
  await deskPage.evaluate(() => { Reflect.set(window, "__liveMarker", "same") })
  const desk = screen(deskPage)
  await expect(desk.assigned.locator('[data-slot="card"]')).toHaveCount(0)
  await expect(desk.unassigned.locator('[data-slot="card"]')).toHaveCount(0)
  expect(await desk.unassignedCount()).toBe(0)

  const { page, tabId } = await startFixturePage(docked, pageServer)
  const pageUrl = page.url()
  expect(await page.title()).toBe(golden.page.title)

  const opened = await openPanel(docked.context, docked.extensionId, tabId)
  return { page, pageUrl, tabId, desk, opened }
}

type Workspace = Awaited<ReturnType<typeof openWorkspace>>

async function withPanel(
  installation: Installation,
  deskPage: Page,
  run: (workspace: Workspace) => Promise<void>,
) {
  const { golden, pageServer } = installation
  const workspace = await openWorkspace(installation, deskPage)
  const { page, opened } = workspace
  await withRelease(async () => {
    const panel = opened.panel
    await page.bringToFront()
    expect(await rendered(panel, () => panel.evaluate("document.body.innerText"), contains(pageServer.url))).toContain(pageServer.url)
    expect(await rendered(page, () => page.evaluate(() => ({
      width: outerWidth, height: outerHeight, dpr: devicePixelRatio,
    })), matches({ width: golden.viewport.width, height: golden.viewport.height, dpr: golden.viewport.deviceScaleFactor }))).toEqual({ width: golden.viewport.width, height: golden.viewport.height, dpr: golden.viewport.deviceScaleFactor })
    expect(await rendered(panel, () => panel.evaluate("devicePixelRatio"), matches(golden.viewport.deviceScaleFactor))).toBe(golden.viewport.deviceScaleFactor)
    await run(workspace)
    expect(pageServer.requests.filter(({ path }) => path.startsWith("/api"))).toEqual([])
  }, () => opened.close())
}

async function markFirstNote(page: Page, panel: Panel, golden: LivePageSubmitGolden) {
  await panel.clickText("Jelölés rajzolása")
  expect(await rendered(panel, () => panel.evaluate('document.querySelector(\'button[aria-pressed="true"]\')?.textContent ?? ""'), matches("Jelölés rajzolása")))
    .toBe("Jelölés rajzolása")

  await markElement(page, panel, golden.page.markSelector, 1)
  await typeNote(panel, 0, golden.panel.note)
  expect((await readMarks(panel))[0]?.note).toBe(golden.panel.note)
}

drafts("discards drafts on tab and URL changes and ignores a late capture", async ({ draftDesk, page: deskPage }) => {
  const { golden, service, docked } = draftDesk
  await withPanel(draftDesk, deskPage, async ({ page, pageUrl, desk, opened: { panel } }) => {
    await chooseTarget(panel, golden.panel.sessionLabel, "s-w27")
    await seedAssignedSubmission(docked.context, service.url, undefined, service.sample)
    await chooseTarget(panel, golden.panel.sessionLabel, "s-coord")
    await chooseTarget(panel, golden.panel.issueLabel, "SHOP-101")
    await expect(desk.assigned.locator('[data-slot="card"]')).toHaveCount(1)
    // The three discarded drafts can exceed Chrome's capture quota. Use
    // this page's pixels for them and restore native capture on release.
    const worker = docked.context.serviceWorkers()[0] ?? await docked.context.waitForEvent("serviceworker")
    const recording = await page.screenshot()
    const restore = await worker.evaluateHandle((image) => {
      const original = chrome.tabs.captureVisibleTab.bind(chrome.tabs)
      let calls = 0
      chrome.tabs.captureVisibleTab = () => {
        calls++
        return Promise.resolve(image)
      }
      return () => {
        chrome.tabs.captureVisibleTab = original
        return calls
      }
    }, `data:image/png;base64,${recording.toString("base64")}`)
    await withRelease(async () => {
      await panel.clickText("Jelölés rajzolása")
      await markElement(page, panel, golden.page.markSelector, 1)
      await typeNote(panel, 0, golden.panel.note)
      const other = await docked.context.newPage()
      try {
        await other.goto(`${pageUrl}?draft=other-tab`)
        await other.bringToFront()
        expect(await rendered(panel, () => panel.evaluate('document.querySelector("[data-slot=panel-header] p")?.textContent'), matches(other.url())))
          .toBe(other.url())
        await expectEmptyDraft(panel, golden.panel.unsetLabel, golden.panel.submitLabel)
      } finally {
        await other.close()
        await page.bringToFront()
      }
      expect(await rendered(panel, () => panel.evaluate('document.querySelector("[data-slot=panel-header] p")?.textContent'), matches(pageUrl)))
        .toBe(pageUrl)
      await chooseTarget(panel, golden.panel.sessionLabel, "s-coord")
      await chooseTarget(panel, golden.panel.issueLabel, "SHOP-101")
      await panel.clickText("Jelölés rajzolása")
      await markElement(page, panel, "#apple", 1)
      await typeNote(panel, 0, golden.panel.note)
      await page.evaluate(() => { history.pushState(null, "", "#another-page") })
      expect(await rendered(panel, () => panel.evaluate('document.querySelector("[data-slot=panel-header] p")?.textContent'), matches(`${pageUrl}#another-page`)))
        .toBe(`${pageUrl}#another-page`)
      await expectEmptyDraft(panel, golden.panel.unsetLabel, golden.panel.submitLabel)
      await page.goto(pageUrl)
      expect(await rendered(panel, () => panel.evaluate('document.querySelector("[data-slot=panel-header] p")?.textContent'), matches(pageUrl)))
        .toBe(pageUrl)
      await checkDelayedCapture(page, panel, golden.page.markSelector)
    }, async () => {
      const calls = await withRelease(() => restore.evaluate(release => release()), () => restore.dispose())
      expect(calls).toBe(3)
    })
    await expectEmptyDraft(panel, golden.panel.unsetLabel, golden.panel.submitLabel)
    // The same tab must still accept a new mark with native capture after the late result.
    await markFirstNote(page, panel, golden)
  })
})

submissions("submits two marked notes unassigned and with both targets while the connected desk view updates without reload", async ({ submissionDesk, page: deskPage }) => {
  const { golden, service, docked } = submissionDesk
  await withPanel(submissionDesk, deskPage, async ({ page, pageUrl, tabId, desk, opened: { panel } }) => {
    const seeded = await seedAssignedSubmission(docked.context, service.url, undefined, service.sample)
    await expect(desk.assigned.locator('[data-slot="card"]')).toHaveCount(1)
    await markFirstNote(page, panel, golden)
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
    expect(await rendered(panel, () => panel.evaluate('document.querySelector("#session-select")?.textContent?.trim() ?? ""'), matches(golden.panel.unsetLabel)))
      .toBe(golden.panel.unsetLabel)
    expect(await rendered(panel, () => panel.evaluate('document.querySelector("#issue-select")?.textContent?.trim() ?? ""'), matches(golden.panel.unsetLabel)))
      .toBe(golden.panel.unsetLabel)
    expect(await rendered(panel, async () => (await readMarks(panel)).length, matches(1))).toBe(1)
    expect(await rendered(panel, () => panel.evaluate(`(() => {
      const visible = (element) => {
        if (!element?.checkVisibility({ opacityProperty: true, visibilityProperty: true })) return false
        const {left, top, right, bottom, width, height} = element.getBoundingClientRect()
        return width > 0 && height > 0 && left >= 0 && top >= 0 && right <= innerWidth && bottom <= innerHeight &&
          [top + 2, bottom - 2].every((y) => element.contains(document.elementFromPoint((left + right) / 2, y)))
      }
      const picture = document.querySelector('[data-slot="mark"] img')
      const note = document.querySelector('[data-slot="mark"] textarea')
      const controls = [...document.querySelectorAll('#session-select, #issue-select')]
      const send = [...document.querySelectorAll('button')].find((button) => button.textContent === ${JSON.stringify(golden.panel.submitLabel)})
      send?.scrollIntoView({ block: "nearest" })
      return {
        heading: visible(document.querySelector('[data-slot="mark"] h2')),
        preview: visible(picture) && picture.naturalWidth > 0,
        note: visible(note) ? note.value : null,
        targets: controls.filter(visible).map((control) => control.textContent),
        send: visible(send) && !send.disabled && getComputedStyle(send).opacity === "1",
      }
    })()`), matches({
      heading: true, preview: true, note: golden.panel.note,
      targets: [golden.panel.unsetLabel, golden.panel.unsetLabel], send: true,
    }))).toEqual({
      heading: true, preview: true, note: golden.panel.note,
      targets: [golden.panel.unsetLabel, golden.panel.unsetLabel], send: true,
    })
    await docked.capture(new URL("live-before-send.png", evidenceUrl))

    await dragArea(page, panel, "#apple", 2)
    await typeNote(panel, 1, secondNote)
    const previews = await readMarks(panel)
    expect(previews.map(({ note }) => note)).toEqual([golden.panel.note, secondNote])
    expect(previews.every(({ image }) => image)).toBe(true)

    const events = await openEvents(service.url)
    await withRelease(async () => {
      await panel.enableNetwork()
      const firstResponse = panel.waitForResponse(`${submissionsRoutes.submit}/`)
      await panel.clickText(golden.panel.submitLabel)
      const posted = await firstResponse
      expect(posted.status).toBe(200)
      await expectTheme(panel, '[data-submit-status="success"]', {
        "background-color": "var(--card)", color: "var(--card-foreground)", "border-radius": "var(--radius)",
      })
      expect(posted.url).toBe(`${service.url}/api/submissions/`)
      const first = decodeSubmission(JSON.parse(posted.body))
      await events.received(2)
      expect(events.events.length).toBe(2)
      const creation = events.events[1]
      if (creation?.kind !== "submission") throw new Error("missing submission creation event")
      expect(creation.submission).toStrictEqual(first)
      expect(first).toMatchObject({
        pageUrl, pageTitle: golden.page.title, marks: [{ note: golden.panel.note }, { note: secondNote }],
      })
      expect(first.sessionId).toBeUndefined()
      expect(first.issueKey).toBeUndefined()
      expect(first.marks).toHaveLength(2)
      const storedFirst = (await readServiceSnapshot(service.url)).submissions.find(({ id }) => id === first.id)
      expect(storedFirst).toStrictEqual(first)
      const origins = await service.origins()
      expect(origins).toHaveLength(2)
      expect(["absent", `chrome-extension://${docked.extensionId}`]).toContain(origins[1])
      console.log(JSON.stringify({ extensionId: docked.extensionId, server: service.url, origin: origins[1], stored: first.id }))

      expect(await rendered(deskPage, async () => desk.unassignedCount(), matches(1))).toBe(1)
      const unassignedCard = desk.unassigned.locator('[data-slot="card"]')
      await expect(unassignedCard).toHaveCount(1)
      const unassignedDetails = await cardDetails(unassignedCard, pageUrl)
      expect(unassignedDetails.url).toBe(pageUrl)
      expect(unassignedDetails.figures.map(({ note }) => note)).toEqual([golden.panel.note, secondNote])
      expect(unassignedDetails.figures.map(({ src }) => src)).toEqual(first.marks.map(({ picture }) => picture.src))
      expect(await mediaHashes(docked.context, service.url, unassignedDetails.figures.map(({ src }) => src)))
        .toEqual(previews.map(({ src }) => sha256DataUrl(src)))
      expect(unassignedDetails.figures.map(({ frame }) => frame)).toEqual(previews.map(({ left, top, width, height }) => ({ left, top, width, height })))
      expect(unassignedDetails.figures.every(({ naturalWidth, naturalHeight, frame }) =>
        naturalWidth > 0 && naturalHeight > 0 && frame !== null)).toBe(true)
      expect(unassignedDetails.badges).toEqual([])
      await savePageEvidence(evidenceUrl, deskPage, "live-unassigned.png")

      const assignedResponse = await docked.context.request.patch(
        assignmentUrl(service.url, first.id),
        { data: { sessionId: "s-coord", issueKey: "SHOP-101" } },
      )
      expect(assignedResponse.status()).toBe(200)
      expect(decodeSubmission(await assignedResponse.json())).toMatchObject({
        id: first.id, sessionId: "s-coord", issueKey: "SHOP-101",
      })
      await events.received(3)
      expect(events.events.length).toBe(3)
      const assignedEvent = events.events[2]
      if (assignedEvent?.kind !== "submission") throw new Error("missing assignment event")
      expect(assignedEvent.submission).toMatchObject({ id: first.id, sessionId: "s-coord", issueKey: "SHOP-101" })

      expect(await rendered(deskPage, async () => desk.unassignedCount(), matches(0))).toBe(0)
      await expect(desk.unassigned.locator('[data-slot="card"]')).toHaveCount(0)
      const assignedLive = desk.assigned.locator('[data-slot="card"]').filter({
        has: deskPage.locator(`img[src=${JSON.stringify(first.marks[0]?.picture.src)}]`),
      })
      await expect(assignedLive).toHaveCount(1)
      const assignedDetails = await cardDetails(assignedLive, pageUrl)
      expect(assignedDetails.badges).toEqual(["s-coord", "SHOP-101"])
      expect(assignedDetails.url).toBe(pageUrl)
      expect(assignedDetails.figures.map(({ note }) => note)).toEqual([golden.panel.note, secondNote])
      expect(assignedDetails.figures.map(({ src }) => src)).toEqual(first.marks.map(({ picture }) => picture.src))
      expect(await mediaHashes(docked.context, service.url, assignedDetails.figures.map(({ src }) => src)))
        .toEqual(previews.map(({ src }) => sha256DataUrl(src)))
      expect(assignedDetails.figures.map(({ naturalWidth, naturalHeight, frame }) => ({ naturalWidth, naturalHeight, frame })))
        .toEqual(unassignedDetails.figures.map(({ naturalWidth, naturalHeight, frame }) => ({ naturalWidth, naturalHeight, frame })))
      expect(assignedDetails.figures.map(({ frame }) => frame))
        .toEqual(previews.map(({ left, top, width, height }) => ({ left, top, width, height })))
      await savePageEvidence(evidenceUrl, deskPage, "live-assigned.png")

      await page.bringToFront()
      const assignedPageUrl = new URL("?draft=assigned", pageUrl).href
      await page.goto(assignedPageUrl)
      expect(await rendered(panel, () => panel.evaluate('document.querySelector("[data-slot=panel-header] p")?.textContent'), matches(assignedPageUrl)))
        .toBe(assignedPageUrl)
      expect(await rendered(panel, async () => (await readMarks(panel)).length, matches(0))).toBe(0)
      await panel.clickText("Jelölés rajzolása")
      await markElement(page, panel, golden.page.markSelector, 1)
      await typeNote(panel, 0, golden.panel.note)
      await dragArea(page, panel, "#apple", 2)
      await typeNote(panel, 1, secondNote)
      const secondPreviews = await readMarks(panel)
      expect(await rendered(panel, () => panel.evaluate('document.querySelector(\'[data-slot="live-panel"]\')?.dataset.tabId ?? ""'), matches(String(tabId))))
        .toBe(String(tabId))
      await chooseTarget(panel, golden.panel.sessionLabel, "s-coord")
      await chooseTarget(panel, golden.panel.issueLabel, "SHOP-101")
      expect(await rendered(panel, () => panel.evaluate('document.querySelector("#session-select")?.textContent?.trim() ?? ""'), matches("s-coord"))).toBe("s-coord")
      expect(await rendered(panel, () => panel.evaluate('document.querySelector("#issue-select")?.textContent?.trim() ?? ""'), matches("SHOP-101"))).toBe("SHOP-101")
      const liveTitle = `${golden.page.title} (frissítve)`
      await panel.evaluate(`void (globalThis.submissionTitle = new Promise(resolve => {
        function updated(tabId, change) {
          if (tabId !== ${String(tabId)} || change.title !== ${JSON.stringify(liveTitle)}) return
          chrome.tabs.onUpdated.removeListener(updated)
          resolve(change.title)
        }
        chrome.tabs.onUpdated.addListener(updated)
      }))`)
      await page.evaluate((title) => { document.title = title }, liveTitle)
      expect(await panel.evaluate("globalThis.submissionTitle")).toBe(liveTitle)
      expect(page.url()).toBe(assignedPageUrl)
      const secondResponse = panel.waitForResponse(`${submissionsRoutes.submit}/`)
      await panel.clickText(golden.panel.submitLabel)
      const postedAgain = await secondResponse
      expect(postedAgain.status).toBe(200)
      expect(postedAgain.url).toBe(`${service.url}/api/submissions/`)
      const second = decodeSubmission(JSON.parse(postedAgain.body))
      await events.received(4)
      expect(events.events.length).toBe(4)
      const secondEvent = events.events[3]
      if (secondEvent?.kind !== "submission") throw new Error("missing second submission event")
      expect(secondEvent.submission).toStrictEqual(second)
      expect(second.id).not.toBe(first.id)
      expect(second).toMatchObject({
        pageUrl: assignedPageUrl,
        pageTitle: liveTitle,
        sessionId: "s-coord",
        issueKey: "SHOP-101",
        marks: [{ note: golden.panel.note }, { note: secondNote }],
      })
      expect(await mediaHashes(docked.context, service.url, second.marks.map(({ picture }) => picture.src)))
        .toEqual(secondPreviews.map(({ src }) => sha256DataUrl(src)))
      await expectEmptyDraft(panel, golden.panel.unsetLabel, golden.panel.submitLabel)
      await panel.clickText(golden.panel.submitLabel)
      expect(await desk.unassignedCount()).toBe(0)
      await expect(desk.unassigned.locator('[data-slot="card"]')).toHaveCount(0)
      await expect(liveCards(desk.assigned, golden.page.title)).toHaveCount(2)
      expect(await deskPage.evaluate(() => {
        const value: unknown = Reflect.get(window, "__liveMarker")
        return value
      })).toBe("same")

      const snapshot = await readServiceSnapshot(service.url)
      expect(snapshot.submissions.map(({ id }) => id).sort()).toEqual([seeded.id, first.id, second.id].sort())
      expect(snapshot.submissions.find(({ id }) => id === second.id)).toStrictEqual(second)
      expect(snapshot.sessions.map(({ id }) => id)).toContain("s-coord")
      expect(snapshot.issues.map(({ key }) => key)).toContain("SHOP-101")

      await deskPage.reload()
      await expect(deskPage.getByRole("heading", { name: "Beküldések", exact: true })).toBeVisible()
      const persistedLive = liveCards(deskPage.getByRole("region", { name: "Hozzárendelt", exact: true }), golden.page.title)
      await expect(persistedLive).toHaveCount(2)
      const secondPicture = second.marks[0]?.picture.src
      if (secondPicture === undefined) throw new Error("missing second submission picture")
      const persistedSecond = persistedLive.filter({ has: deskPage.locator(`img[src=${JSON.stringify(secondPicture)}]`) })
      await expect(persistedSecond).toHaveCount(1)
      expect((await cardDetails(persistedSecond, assignedPageUrl)).figures.map(({ src }) => src)).toEqual(second.marks.map(({ picture }) => picture.src))
      for (const card of await persistedLive.all()) {
        expect(await card.locator('[data-slot="badge"]').allTextContents()).toEqual(["s-coord", "SHOP-101"])
        expect(await card.locator("figcaption").allTextContents()).toEqual([golden.panel.note, secondNote])
      }
      const inventory = await readServiceInventory(service)
      expect(inventory.ids).toHaveLength(3)
      expect(inventory.media).toHaveLength(6)

    }, () => events.close())
  })
})
