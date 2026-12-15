import { Buffer } from "node:buffer"
import { expect, type BrowserContext, type CDPSession, type Page, type Worker } from "@playwright/test"
import type { ChromeWithExtension } from "../../src/browser/extension-loader.ts"
import type { Panel } from "./panel.ts"

declare const chrome: {
  tabs: {
    query(query: { url?: string }): Promise<Array<{ id?: number }>>
  }
  scripting: {
    getRegisteredContentScripts(): Promise<Array<{ id: string }>>
  }
}

export interface PanelMark {
  readonly id: string
  readonly kind: string
  readonly note: string
  readonly image: boolean
  readonly naturalWidth: number
  readonly naturalHeight: number
  readonly left: string
  readonly top: string
  readonly width: string
  readonly height: string
  readonly src: string
}

export async function workerFor(context: BrowserContext, extensionId: string): Promise<Worker> {
  const url = `chrome-extension://${extensionId}/background.js`
  const listed = context.serviceWorkers().find((worker) => worker.url() === url)
  if (listed) return listed
  return context.waitForEvent("serviceworker", { predicate: (worker) => worker.url() === url })
}

export async function tabIdFor(worker: Worker, url: string): Promise<number> {
  const id = await worker.evaluate(async (address) => {
    const [tab] = await chrome.tabs.query({ url: `${address}/index.html` })
    return tab?.id
  }, url)
  if (id === undefined) throw new Error(`no tab for ${url}`)
  return id
}

export async function waitForLiveContent(worker: Worker): Promise<void> {
  await expect
    .poll(() =>
      worker.evaluate(async () => {
        const scripts = await chrome.scripting.getRegisteredContentScripts()
        return scripts.some((script) => script.id === "review-desk-live-content")
      }),
    )
    .toBe(true)
}

export async function startFixturePage(
  loaded: ChromeWithExtension,
  serverUrl: string,
): Promise<{ page: Page; worker: Worker; tabId: number }> {
  const worker = await workerFor(loaded.context, loaded.extensionId)
  await waitForLiveContent(worker)
  const page = await loaded.context.newPage()
  await page.goto(`${serverUrl}/index.html`)
  await page.bringToFront()
  const tabId = await tabIdFor(worker, serverUrl)
  return { page, worker, tabId }
}

export async function configureDesk(context: BrowserContext, extensionId: string, deskUrl: string): Promise<void> {
  const options = await context.newPage()
  try {
    await options.goto(`chrome-extension://${extensionId}/options.html`)
    await options.getByLabel("A Desk szerver címe").fill(deskUrl)
    await options.getByRole("button", { name: "Mentés" }).click()
    await options.goto("about:blank")
    await options.goto(`chrome-extension://${extensionId}/options.html`)
    await expect(options.getByLabel("A Desk szerver címe")).toHaveValue(deskUrl)
  } finally {
    await options.close()
  }
}

export async function readMarks(panel: Panel): Promise<PanelMark[]> {
  return panel.evaluate<PanelMark[]>(`[...document.querySelectorAll('[data-slot="mark"]')].map((card) => {
    const picture = card.querySelector("img")
    const overlay = card.querySelector('[aria-hidden="true"]')
    const note = card.querySelector("textarea")
    return {
      id: card.dataset.markId ?? "",
      kind: card.dataset.markKind ?? "",
      note: note?.value ?? "",
      image: (picture?.src ?? "").startsWith("data:image/png;base64,"),
      naturalWidth: picture?.naturalWidth ?? 0,
      naturalHeight: picture?.naturalHeight ?? 0,
      left: overlay?.style.left ?? "",
      top: overlay?.style.top ?? "",
      width: overlay?.style.width ?? "",
      height: overlay?.style.height ?? "",
      src: picture?.src ?? "",
    }
  })`)
}

const heldPageSessions = new WeakMap<Page, CDPSession>()

export async function captureEmulatedPage(page: Page): Promise<Buffer> {
  const session = heldPageSessions.get(page)
  if (!session) throw new Error("the page has no emulated viewport")
  const view = await page.evaluate(() => ({ width: innerWidth, height: innerHeight }))
  const shot = await session.send("Page.captureScreenshot", {
    format: "png",
    captureBeyondViewport: true,
    clip: { x: 0, y: 0, width: view.width, height: view.height, scale: 1 },
  })
  return Buffer.from(shot.data, "base64")
}

export async function prepareMarkingWindow(
  page: Page,
  panel: Panel,
  totalWidth: number,
  totalHeight: number,
  dpr: number,
): Promise<void> {
  const panelWidth = (await panel.size()).width
  await panel.setMetrics(panelWidth, totalHeight, dpr)
  const pageSession = await page.context().newCDPSession(page)
  heldPageSessions.set(page, pageSession)
  await pageSession.send("Emulation.setDeviceMetricsOverride", {
    width: totalWidth - panelWidth,
    height: totalHeight,
    deviceScaleFactor: dpr,
    mobile: false,
  })
  await expect
    .poll(() => page.evaluate(() => ({ width: innerWidth, height: innerHeight, dpr: devicePixelRatio })))
    .toEqual({ width: totalWidth - panelWidth, height: totalHeight, dpr })
  await expect
    .poll(() => panel.evaluate("({ width: innerWidth, height: innerHeight, dpr: devicePixelRatio })"))
    .toEqual({ width: panelWidth, height: totalHeight, dpr })
}

async function markUntil(
  panel: Panel,
  expected: number,
  action: () => Promise<void>,
): Promise<void> {
  await expect
    .poll(
      async () => {
        if ((await readMarks(panel)).length >= expected) return true
        await action()
        return await expect
          .poll(async () => (await readMarks(panel)).length, { timeout: 600, intervals: [50] })
          .toBeGreaterThanOrEqual(expected)
          .then(
            () => true,
            () => false,
          )
      },
      { intervals: [200], timeout: 15000 },
    )
    .toBe(true)
}

export async function markElement(
  page: Page,
  panel: Panel,
  selector: string,
  expected: number,
): Promise<{ left: number; top: number; width: number; height: number }> {
  const box = await page.locator(selector).boundingBox()
  if (!box) throw new Error(`the ${selector} mark target is missing`)
  const view = await page.evaluate(() => ({ width: innerWidth, height: innerHeight }))
  await markUntil(panel, expected, async () => {
    await page.locator(selector).click()
  })
  return {
    left: (box.x / view.width) * 100,
    top: (box.y / view.height) * 100,
    width: (box.width / view.width) * 100,
    height: (box.height / view.height) * 100,
  }
}

export async function dragArea(
  page: Page,
  panel: Panel,
  selector: string,
  expected: number,
): Promise<void> {
  const row = await page.locator(selector).boundingBox()
  if (!row) throw new Error(`the ${selector} drag target is missing`)
  const drag = {
    x: row.x + 24,
    y: row.y + 12,
    endX: row.x + row.width - 24,
    endY: row.y + row.height - 12,
  }
  await markUntil(panel, expected, async () => {
    await page.mouse.move(drag.x, drag.y)
    await page.mouse.down()
    await page.mouse.move(drag.endX, drag.endY, { steps: 8 })
    await page.mouse.up()
  })
}

export async function typeNote(panel: Panel, index: number, text: string): Promise<void> {
  await panel.typeInto(`[data-slot="mark"]:nth-of-type(${String(index + 1)}) textarea`, text)
  await expect.poll(async () => (await readMarks(panel))[index]?.note ?? "").toBe(text)
}

export async function chooseTarget(panel: Panel, label: string, option: string): Promise<void> {
  const triggerId = label === "Munkamenet" ? "session-select" : "issue-select"
  await panel.clickSelector(`#${triggerId}`)
  const optionText = async () => panel.evaluate<string[]>(`[...document.querySelectorAll('[role="option"]')].map((item) => item.textContent?.trim() ?? "")`)
  await expect.poll(optionText).toContain(option)
  expect(await optionText()).toContain(option)
  const point = await panel.evaluate<{ x: number; y: number }>(`(async () => {
    await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)))
    const target = [...document.querySelectorAll('[role="option"]')].find((item) => item.textContent?.trim() === ${JSON.stringify(option)})
    if (!(target instanceof HTMLElement)) throw new Error("option not found")
    const box = target.getBoundingClientRect()
    return { x: box.left + box.width / 2, y: box.top + box.height / 2 }
  })()`)
  await panel.clickPoint(point.x, point.y)
  await expect.poll(() => panel.evaluate(`document.querySelector(${JSON.stringify(`#${triggerId}`)})?.textContent?.trim() ?? ""`))
    .toBe(option)
}
