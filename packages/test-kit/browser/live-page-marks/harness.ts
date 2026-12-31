import { rendered } from "@easter-review-desk/browser-harness/browser/rendered"
import { Schema } from "effect"
import { mkdir } from "node:fs/promises"
import { Buffer } from "node:buffer"
import { fileURLToPath } from "node:url"
import { expect } from "@playwright/test"
import type { BrowserContext, CDPSession, Page, Worker } from "@playwright/test"
import type { ChromeWithExtension } from "@easter-review-desk/browser-harness/browser/extension-loader"
import type { StaticServer } from "@easter-review-desk/browser-harness/browser/static-server"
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
  const registered = await worker.evaluate(async () => {
    const scope: object = globalThis
    if (!("registration" in scope) || !(scope.registration instanceof ServiceWorkerRegistration)) {
      throw new Error("Missing worker registration")
    }
    const { registration } = scope
    if (!registration.installing && !registration.waiting && !registration.active) {
      await new Promise<void>((resolve) => {
        registration.addEventListener("updatefound", () => { resolve() }, { once: true })
      })
    }
    const current = registration.installing ?? registration.waiting ?? registration.active
    if (!current) throw new Error("Missing extension worker")
    if (current.state !== "activated") await new Promise<void>((resolve, reject) => {
      const changed = () => {
        if (current.state === "activated") resolve()
        else if (current.state === "redundant") reject(new Error("Extension worker replaced"))
        else return
        current.removeEventListener("statechange", changed)
      }
      current.addEventListener("statechange", changed)
      changed()
    })
    const scripts = await chrome.scripting.getRegisteredContentScripts()
    return scripts.some((script) => script.id === "review-desk-live-content")
  })
  expect(registered).toBe(true)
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

const panelMarks = Schema.Array(Schema.Struct({
  id: Schema.String,
  kind: Schema.String,
  note: Schema.String,
  image: Schema.Boolean,
  naturalWidth: Schema.Number,
  naturalHeight: Schema.Number,
  left: Schema.String,
  top: Schema.String,
  width: Schema.String,
  height: Schema.String,
  src: Schema.String,
}))
const decodeMarks = Schema.decodeUnknownSync(panelMarks)

export async function readMarks(panel: Pick<Panel, "evaluate">): Promise<typeof panelMarks.Type> {
  return decodeMarks(await panel.evaluate(`[...document.querySelectorAll('[data-slot="mark"]')].map((card) => {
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
      src: picture?.src ?? "",
    }
  })`))
}

export async function waitForMark(panel: { evaluate(expression: string): Promise<unknown> }, expected: number) {
  return panel.evaluate(`new Promise((resolve) => {
    const observer = new MutationObserver(check)
    function check() {
      const count = document.querySelectorAll('[data-slot="mark"]').length
      if (count < ${String(expected)}) return
      observer.disconnect()
      resolve(count === ${String(expected)})
    }
    observer.observe(document.body, { childList: true, subtree: true })
    check()
  })`)
}

// Chrome can load the panel document before it allocates the docked viewport.
export async function dockedWidth(panel: Pick<Panel, "evaluate" | "size">) {
  const size = await rendered(panel, () => panel.size(), value => value.width > 0)
  return size.width
}

export async function waitForDock(page: Page, fullWidth: number, panelWidth: number) {
  const size = await page.evaluate((width) => new Promise<{ width: number; height: number }>((resolve) => {
    function check() {
      if (innerWidth > width) return
      window.removeEventListener("resize", check)
      resolve({ width: innerWidth, height: innerHeight })
    }
    window.addEventListener("resize", check)
    check()
  }), fullWidth - panelWidth)
  expect(size.width < fullWidth).toBe(true)
  await page.setViewportSize(size)
  expect(await page.evaluate(() => ({ width: innerWidth, height: innerHeight }))).toEqual(size)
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
  evidence: URL,
  viewport: { width: number; height: number },
  context: BrowserContext,
  shots: EvidenceShots,
  panelWidth: number,
  filename: string,
  panelCrop?: PanelCrop,
): Promise<Buffer> {
  const composer = await context.newPage()
  try {
    await composer.setViewportSize(viewport)
    await composer.setContent(
      "<style>html,body{margin:0;background:#dfe4ea;overflow:hidden}body{display:flex;align-items:flex-start;width:100vw;height:100vh}" +
        "img{display:block;height:auto}#panel-crop{position:relative;overflow:hidden}</style>" +
        '<img id="page"><div id="panel-crop"><img id="panel"></div>',
    )
    await composer.evaluate(
      ({ pageSource, panelSource, width, height, panel, crop }) => {
        const pageImage = document.querySelector<HTMLImageElement>("#page")
        const panelImage = document.querySelector<HTMLImageElement>("#panel")
        const panelBox = document.querySelector<HTMLDivElement>("#panel-crop")
        if (!pageImage || !panelImage || !panelBox) throw new Error("evidence images missing")
        pageImage.src = pageSource
        panelImage.src = panelSource
        pageImage.style.width = `${String(width - panel)}px`
        panelBox.style.width = `${String(panel)}px`
        panelBox.style.height = `${String(crop ? crop.height : height)}px`
        panelImage.style.width = `${String(panel)}px`
        if (crop) {
          panelImage.style.position = "absolute"
          panelImage.style.left = "0"
          panelImage.style.top = `${String(-crop.y)}px`
        } else {
          panelImage.style.height = `${String(height)}px`
        }
      },
      {
        pageSource: dataUrl(shots.page),
        panelSource: dataUrl(shots.panel),
        panel: panelWidth,
        ...viewport,
        crop: panelCrop ?? null,
      },
    )
    await composer.evaluate(async () => {
      await Promise.all([...document.images].map(image => image.decode()))
      if (![...document.images].every(image => image.complete && image.naturalWidth > 0)) throw new Error("Incomplete image")
    })
    await mkdir(fileURLToPath(evidence), { recursive: true })
    return await composer.screenshot({ path: fileURLToPath(new URL(filename, evidence)) })
  } finally {
    await composer.close()
  }
}

export async function markLayer(session: CDPSession) {
  const { root } = await session.send("DOM.getDocument", { depth: -1, pierce: true })
  const html = root.children?.find(node => node.localName === "html")
  const layer = html?.children?.find(node => node.localName === "desk-marks-layer")
  const shadow = layer?.shadowRoots?.find(node => node.shadowRootType === "closed")
  if (!shadow) throw new Error("Missing closed mark layer")
  return shadow
}
