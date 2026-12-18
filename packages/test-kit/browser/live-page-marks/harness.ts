import { mkdir } from "node:fs/promises"
import { Buffer } from "node:buffer"
import { fileURLToPath } from "node:url"
import { expect } from "@playwright/test"
import type { BrowserContext, Page, Worker } from "@playwright/test"
import type { ChromeWithExtension } from "../../src/browser/extension-loader.ts"
import type { StaticServer } from "../../src/browser/static-server.ts"
import type { Panel } from "./panel.ts"

declare global {
  var __captureCalls: { calls: number } | undefined
}

declare const chrome: {
  tabs: {
    query(query: { url?: string; active?: boolean; currentWindow?: boolean }): Promise<Array<{ id?: number; url?: string }>>
    captureVisibleTab(...args: unknown[]): Promise<string>
  }
  scripting: {
    getRegisteredContentScripts(): Promise<Array<{ id: string }>>
  }
}

export const evidence = new URL("../../../../docs/evidence/issue-64/", import.meta.url)

export function workerUrl(extensionId: string): string {
  return `chrome-extension://${extensionId}/background.js`
}

export async function workerFor(context: BrowserContext, extensionId: string): Promise<Worker> {
  const url = workerUrl(extensionId)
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

export async function countCaptures(context: BrowserContext, extensionId: string): Promise<() => Promise<number>> {
  const worker = await workerFor(context, extensionId)
  await worker.evaluate(() => {
    const original = chrome.tabs.captureVisibleTab.bind(chrome.tabs)
    const state = { calls: 0 }
    globalThis.__captureCalls = state
    Object.defineProperty(chrome.tabs, "captureVisibleTab", {
      configurable: true,
      value: (...args: unknown[]) => {
        state.calls += 1
        return original(...args)
      },
    })
  })
  return async () => {
    const state = await worker.evaluate(() => globalThis.__captureCalls?.calls ?? 0)
    return state
  }
}

export interface MarksPanel {
  id: string
  kind: string
  note: string
  image: boolean
  naturalWidth: number
  naturalHeight: number
  left: string
  top: string
  width: string
  height: string
}

export async function readMarks(panel: Panel): Promise<MarksPanel[]> {
  return panel.evaluate<MarksPanel[]>(`[...document.querySelectorAll('[data-slot="mark"]')].map((card) => {
    const picture = card.querySelector("img")
    const overlay = card.querySelector('[data-slot="mark-preview"] [aria-hidden="true"]')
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
    }
  })`)
}

export async function prepareMarkingWindow(page: Page, panel: Panel, tabId: number): Promise<void> {
  const view = () => page.evaluate(() => ({ width: innerWidth, height: innerHeight }))
  const captured = (): Promise<{ width: number; height: number } | null> =>
    panel.evaluate<{ width: number; height: number } | null>(`(async () => {
      let reply
      try {
        reply = await chrome.runtime.sendMessage({ live: "capture", id: crypto.randomUUID(), tabId: ${String(tabId)} })
      } catch {
        return null
      }
      if (!reply || reply.live !== "captured") return null
      const image = new Image()
      image.src = reply.dataUrl
      try {
        await image.decode()
      } catch {
        return null
      }
      return { width: image.naturalWidth, height: image.naturalHeight }
    })()`)

  const docked: { width: number; height: number }[] = []
  await expect
    .poll(
      async () => {
        const size = await captured()
        if (size === null) return false
        const current = await view()
        if (size.width === current.width && size.height === current.height) return false
        docked.push(size)
        return true
      },
      { intervals: [300], timeout: 20000 },
    )
    .toBe(true)
  const size = docked[0]
  if (!size) throw new Error("the docked tab size is missing")
  await page.setViewportSize(size)
  await expect.poll(view).toEqual(size)
}

export async function startFixturePage(
  loaded: ChromeWithExtension,
  server: StaticServer,
): Promise<{ page: Page; worker: Worker; tabId: number }> {
  const worker = await workerFor(loaded.context, loaded.extensionId)
  await waitForLiveContent(worker)
  const page = await loaded.context.newPage()
  await page.goto(`${server.url}/index.html`)
  await page.bringToFront()
  const tabId = await tabIdFor(worker, server.url)
  return { page, worker, tabId }
}

function dataUrl(picture: Buffer): string {
  return `data:image/png;base64,${picture.toString("base64")}`
}

export interface EvidenceShots {
  page: Buffer
  panel: Buffer
}

export async function evidenceShots(page: Page, panel: Panel): Promise<EvidenceShots> {
  const session = await page.context().newCDPSession(page)
  try {
    const shot = await session.send("Page.captureScreenshot", { format: "png" })
    return {
      page: Buffer.from(shot.data, "base64"),
      panel: await panel.screenshot(),
    }
  } finally {
    await session.detach()
  }
}

export async function samplePicture(
  context: BrowserContext,
  picture: Buffer,
  points: Array<{ x: number; y: number }>,
): Promise<number[][]> {
  const reader = await context.newPage()
  try {
    await reader.setContent('<img id="picture">')
    return await reader.evaluate(
      async ({ source, spots }) => {
        const image = document.querySelector<HTMLImageElement>("#picture")
        if (!image) throw new Error("picture reader is missing")
        image.src = source
        await image.decode()
        const canvas = document.createElement("canvas")
        canvas.width = image.naturalWidth
        canvas.height = image.naturalHeight
        const context2d = canvas.getContext("2d")
        if (!context2d) throw new Error("canvas is unavailable")
        context2d.drawImage(image, 0, 0)
        return spots.map(({ x, y }) =>
          Array.from(context2d.getImageData(Math.round(x), Math.round(y), 1, 1).data).slice(0, 3),
        )
      },
      { source: dataUrl(picture), spots: points },
    )
  } finally {
    await reader.close()
  }
}

export interface PanelCrop {
  y: number
  height: number
}

export async function composeEvidence(
  context: BrowserContext,
  shots: EvidenceShots,
  panelWidth: number,
  filename: string,
  panelCrop?: PanelCrop,
): Promise<Buffer> {
  const composer = await context.newPage()
  try {
    await composer.setViewportSize({ width: 1400, height: 900 })
    await composer.setContent(
      "<style>html,body{margin:0;background:#dfe4ea;overflow:hidden}body{display:flex;align-items:flex-start;width:1400px;height:900px}" +
        "img{display:block;height:auto}#panel-crop{position:relative;overflow:hidden}</style>" +
        '<img id="page"><div id="panel-crop"><img id="panel"></div>',
    )
    await composer.evaluate(
      ({ pageSource, panelSource, width, panel, crop }) => {
        const pageImage = document.querySelector<HTMLImageElement>("#page")
        const panelImage = document.querySelector<HTMLImageElement>("#panel")
        const panelBox = document.querySelector<HTMLDivElement>("#panel-crop")
        if (!pageImage || !panelImage || !panelBox) throw new Error("evidence images missing")
        pageImage.src = pageSource
        panelImage.src = panelSource
        pageImage.style.width = `${String(width - panel)}px`
        panelBox.style.width = `${String(panel)}px`
        panelBox.style.height = `${String(crop ? crop.height : 900)}px`
        panelImage.style.width = `${String(panel)}px`
        if (crop) {
          panelImage.style.position = "absolute"
          panelImage.style.left = "0"
          panelImage.style.top = `${String(-crop.y)}px`
        } else {
          panelImage.style.height = "900px"
        }
      },
      {
        pageSource: dataUrl(shots.page),
        panelSource: dataUrl(shots.panel),
        panel: panelWidth,
        width: 1400,
        crop: panelCrop ?? null,
      },
    )
    await composer.waitForFunction(() =>
      [...document.images].every((image) => image.complete && image.naturalWidth > 0),
    )
    await mkdir(fileURLToPath(evidence), { recursive: true })
    return await composer.screenshot({ path: fileURLToPath(new URL(filename, evidence)) })
  } finally {
    await composer.close()
  }
}
