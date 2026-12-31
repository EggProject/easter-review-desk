import { prebuiltExtension } from "../../../../scripts/browser/extension.ts"
import { config as shared } from "@easter-review-desk/browser-harness/config"
import { config } from "./config.ts"
import { viewport } from "../frame-messages/config.ts"
import { mkdir } from "node:fs/promises"
import { fileURLToPath } from "node:url"
import { expect, test } from "@playwright/test"
import type { Page } from "@playwright/test"
import { launchChromeWithExtension } from "@easter-review-desk/browser-harness/browser/extension-loader"
import { startStaticServer } from "@easter-review-desk/browser-harness/browser/static-server"
import { startService } from "@easter-review-desk/browser-harness/browser-harness"
import { decodeReport } from "../extension-install/report.ts"
import { Schema } from "effect"
import { request } from "./messages.ts"

declare const chrome: {
  tabs: {
    captureVisibleTab(windowId: number, options: { format: "png" }): Promise<string>
    query(query: { url?: string; active?: boolean }): Promise<Array<{ id?: number; active?: boolean; url?: string }>>
    get(id: number): Promise<{ active?: boolean; windowId?: number }>
    update(id: number, properties: { active: boolean }): Promise<unknown>
  }
}

declare global {
  var __tabsGetHook: { calls: number; original: typeof chrome.tabs.get } | undefined
}

const extension = fileURLToPath(new URL(shared.extensionBuild + "/", new URL("../../../../apps/extension/", import.meta.url)))
const fixtures = fileURLToPath(new URL(".", import.meta.url))
const evidence = new URL(config.evidenceDirectory, import.meta.url)

test.beforeAll(() => {
  const product = fileURLToPath(new URL("../../../../apps/extension/", import.meta.url))
  const result = prebuiltExtension(product)
  expect(result.status, "extension build exit code").toBe(0)
})

async function configure(page: Page, id: string, origin: string) {
  await page.goto(`chrome-extension://${id}/options.html`)
  await page.getByLabel("A Desk szerver címe").fill(origin)
  await page.getByRole("button", { name: "Mentés" }).click()
  await page.goto("about:blank")
  await page.goto(`chrome-extension://${id}/options.html`)
  await expect(page.getByLabel("A Desk szerver címe")).toHaveValue(origin)
}

function picture(reply: unknown, id: string): string {
  expect(reply, `capture ${id}`).toMatchObject({ reviewDesk: "captured", id })
  if (typeof reply !== "object" || reply === null || !("dataUrl" in reply) || typeof reply.dataUrl !== "string") {
    throw new Error(`Missing picture for ${id}`)
  }
  expect(reply.dataUrl.startsWith("data:image/png;base64,")).toBe(true)
  return reply.dataUrl
}

async function evidencePage(page: Page, filename: string, title: string, details: string, image?: string) {
  await page.setContent("<html lang='hu'><head><meta charset='utf-8'><title>Rögzítés ellenőrzése</title></head><body><h1></h1><p></p><img alt='A rögzített lap'></body></html>")
  await page.evaluate(({ title, details, image }) => {
    document.body.style.cssText = "font: 24px system-ui; margin: 40px; background: #f3f4f6; color: #222"
    const heading = document.querySelector("h1")
    const paragraph = document.querySelector("p")
    const picture = document.querySelector("img")
    if (!heading || !paragraph || !picture) throw new Error("Evidence elements missing")
    heading.textContent = title
    paragraph.textContent = details
    if (image) { picture.src = image; picture.style.cssText = "width: 100%; max-height: 1000px; object-fit: contain; object-position: top left" }
    else picture.remove()
  }, { title, details, image })
  if (image) await expect(page.locator("img")).toHaveJSProperty("complete", true)
  const path = fileURLToPath(new URL(filename, evidence))
  // The original native quota measurement is historical evidence.
  expect(path).not.toBe(fileURLToPath(new URL("capture-quota.png", evidence)))
  await mkdir(evidence, { recursive: true })
  await page.screenshot({ path })
}

test("captures the configured origin and refuses other origins and frames", async () => {
  const servers = await Promise.all([startStaticServer(fixtures), startStaticServer(fixtures), startStaticServer(fixtures)])
  const [app, content, other] = servers
  expect(new Set(servers.map((server) => server.url)).size).toBe(3)
  const loaded = await launchChromeWithExtension(extension)
  try {
    const page = await loaded.context.newPage()
    await page.setViewportSize(viewport)
    await configure(page, loaded.extensionId, app.url)
    await page.goto(app.url)
    await page.bringToFront()
    await page.locator(".product-list li:nth-child(18)").evaluate((row) => { row.scrollIntoView({ block: "start" }) })
    const visible = await page.locator(".product-list li").evaluateAll((rows) => {
      const box = document.querySelector(".product-list")?.getBoundingClientRect()
      if (!box) throw new Error("Product list missing")
      return rows.filter((row) => { const rect = row.getBoundingClientRect(); return rect.top >= box.top && rect.bottom <= box.bottom }).map((row) => row.textContent)
    })
    expect(visible).toEqual(["18. termék", "19. termék", "20. termék", "21. termék", "22. termék"])
    await page.locator(".product-list li:nth-child(20)").evaluate(async (row) => {
      const marker = document.createElement("div")
      marker.style.cssText = "position:absolute;inset:0;border:4px solid #ff00ff;pointer-events:none"
      if (!(row instanceof HTMLElement)) throw new Error("Row is not an HTML element")
      row.style.position = "relative"
      row.append(marker)
      marker.hidden = true
      await new Promise<void>((resolve) => { requestAnimationFrame(() => { requestAnimationFrame(() => { resolve() }) }) })
    })
    expect(await request(page, "hello", "app-hello")).toMatchObject({ reviewDesk: "ready", id: "app-hello" })
    const dataUrl = picture(await request(page, "capture", "app-capture"), "app-capture")
    const samples = await page.evaluate(async (dataUrl) => {
      const image = new Image()
      image.src = dataUrl
      await image.decode()
      const canvas = document.createElement("canvas")
      canvas.width = image.naturalWidth
      canvas.height = image.naturalHeight
      const ctx = canvas.getContext("2d")
      if (!ctx) throw new Error("Canvas unavailable")
      ctx.drawImage(image, 0, 0)
      const list = document.querySelector(".product-list")?.getBoundingClientRect()
      const row = document.querySelector(".product-list li:nth-child(20)")?.getBoundingClientRect()
      if (!list || !row) throw new Error("Sample locations missing")
      const drawing = ctx
      function colour(x: number, y: number) { return Array.from(drawing.getImageData(Math.floor(x * image.naturalWidth / innerWidth), Math.floor(y * image.naturalHeight / innerHeight), 1, 1).data).slice(0, 3) }
      return { width: image.naturalWidth, height: image.naturalHeight, row: colour(row.right - 40, row.top + 10), marker: colour(row.right - 2, row.top + 10), list: colour(list.right - 8, list.top + 200), page: colour(innerWidth - 8, 200) }
    }, dataUrl)
    expect(samples).toEqual({ ...viewport, row: [240, 173, 55], marker: [240, 173, 55], list: [21, 73, 183], page: [177, 41, 128] })
    await evidencePage(page, "capture-scrollbars.png", "A látható lap képe", "A 20. sor és mindkét görgetősáv a visszakapott képen.", dataUrl)
    await evidencePage(page, "capture-allowed-origin.png", "Engedélyezett cím", `Mentett cím: ${app.url}. A kérés azonosítója: app-capture. Érvényes PNG érkezett.`, dataUrl)
    const refusals: string[] = []
    for (const [origin, id] of [[content.url, "content-capture"], [other.url, "other-capture"]] as const) {
      await page.goto(origin)
      await page.bringToFront()
      const reply = await request(page, "capture", id)
      expect(reply, `origin ${origin}`).toEqual({ reviewDesk: "refused", id })
      refusals.push(`${origin}: ${JSON.stringify(reply)}`)
    }
    await evidencePage(page, "capture-refused-origins.png", "Elutasított címek", `Elkülönített tartalom és független oldal: ${refusals.join("; ")}. Képadat: 0 bájt.`)
    await page.goto(app.url)
    await page.bringToFront()
    await page.evaluate((url) => {
      for (const name of ["same-origin", "sandbox"]) {
        const iframe = document.createElement("iframe")
        iframe.name = name
        if (name === "sandbox") iframe.sandbox.add("allow-scripts")
        iframe.src = url
        document.body.append(iframe)
      }
    }, app.url)
    for (const name of ["same-origin", "sandbox"]) {
      await expect(page.frameLocator(`iframe[name="${name}"]`).locator("h1")).toHaveText("Kosár")
      const frame = page.frame({ name })
      if (!frame) throw new Error(`Frame ${name} missing`)
      expect(await request(frame, "capture", name)).toEqual({ reviewDesk: "refused", id: name })
    }
  } finally {
    await loaded.close()
    await Promise.all(servers.map((server) => server.close()))
  }
})

test("refuses an inactive tab at each of the three checks", async () => {
  const server = await startStaticServer(fixtures)
  const loaded = await launchChromeWithExtension(extension)
  try {
    const page = await loaded.context.newPage()
    await page.setViewportSize(viewport)
    await configure(page, loaded.extensionId, server.url)
    await page.goto(server.url)
    const other = await loaded.context.newPage()
    await other.goto(`${server.url}/?other`)
    const workerUrl = `chrome-extension://${loaded.extensionId}/background.js`
    let worker = loaded.context.serviceWorkers().find((item) => item.url() === workerUrl)
    if (!worker) worker = await loaded.context.waitForEvent("serviceworker", { predicate: (item) => item.url() === workerUrl })
    await other.bringToFront()
    const replies = [await request(page, "capture", "inactive-arrival")]
    expect(replies[0]).toEqual({ reviewDesk: "capture-failed", id: "inactive-arrival", error: "inactive" })
    for (const [check, id] of [[1, "inactive-before"], [2, "inactive-after"]] as const) {
      await page.bringToFront()
      const activeBefore = await worker.evaluate(async (url) => {
        const tabs = await chrome.tabs.query({ url: `${url}/` })
        return tabs.length === 1 && tabs[0]?.active === true
      }, server.url)
      expect(activeBefore, `${id} active tab before request`).toBe(true)
      await worker.evaluate(async ({ check, url }) => {
        const tabs = await chrome.tabs.query({ url: `${url}/?other` })
        const otherId = tabs[0]?.id
        if (otherId === undefined) throw new Error("Other tab missing")
        const original = chrome.tabs.get.bind(chrome.tabs)
        const state = { calls: 0, original }
        globalThis.__tabsGetHook = state
        Object.defineProperty(chrome.tabs, "get", { configurable: true, value: async (tabId: number) => {
          state.calls += 1
          if (state.calls === check) {
            Object.defineProperty(chrome.tabs, "get", { configurable: true, value: original })
            await chrome.tabs.update(otherId, { active: true })
          }
          return original(tabId)
        } })
      }, { check, url: server.url })
      const reply = await request(page, "capture", id)
      expect(reply).toEqual({ reviewDesk: "capture-failed", id, error: "inactive" })
      const hookState = await worker.evaluate(() => {
        const state = globalThis.__tabsGetHook
        if (!state) throw new Error("Hook state missing")
        return { calls: state.calls, restored: chrome.tabs.get === state.original }
      })
      expect(hookState).toEqual({ calls: check, restored: true })
      replies.push(reply)
    }
    await other.setViewportSize(viewport)
    await other.bringToFront()
    await evidencePage(other, "capture-inactive.png", "Inaktív lap", `${replies.map((reply) => JSON.stringify(reply)).join("; ")}. Képadat: 0 bájt.`)
  } finally {
    await loaded.close()
    await server.close()
  }
})

test("maps the Chrome quota error and permits two subsequent native captures", async () => {
  const server = await startStaticServer(fixtures)
  const loaded = await launchChromeWithExtension(extension)
  try {
    const page = await loaded.context.newPage()
    await page.setViewportSize(viewport)
    await configure(page, loaded.extensionId, server.url)
    await page.goto(server.url)
    await page.bringToFront()
    const worker = loaded.context.serviceWorkers()[0] ?? await loaded.context.waitForEvent("serviceworker")
    // Reserve both native quota slots for recovery. The measured limit is documented in bovitmeny.html.
    const png = await page.screenshot()
    await worker.evaluate((image) => {
      const original = chrome.tabs.captureVisibleTab.bind(chrome.tabs)
      let calls = 0
      chrome.tabs.captureVisibleTab = () => {
        calls += 1
        if (calls <= 2) return Promise.resolve(image)
        chrome.tabs.captureVisibleTab = original
        return Promise.reject(new Error("This request exceeds the MAX_CAPTURE_VISIBLE_TAB_CALLS_PER_SECOND quota."))
      }
    }, `data:image/png;base64,${png.toString("base64")}`)
    picture(await request(page, "capture", "quota-1"), "quota-1")
    picture(await request(page, "capture", "quota-2"), "quota-2")
    const third = await request(page, "capture", "quota-3")
    expect(third).toEqual({ reviewDesk: "capture-failed", id: "quota-3", error: expect.stringContaining("MAX_CAPTURE_VISIBLE_TAB_CALLS_PER_SECOND") })
    picture(await request(page, "capture", "quota-4"), "quota-4")
    picture(await request(page, "capture", "quota-5"), "quota-5")
    if (typeof third !== "object" || third === null || !("error" in third) || typeof third.error !== "string") throw new Error("Chrome quota error missing")
  } finally {
    await loaded.close()
    await server.close()
  }
})

// Separate from controlled recovery so no worker hook can supply the quota error.
test("Chrome rejects one of three concurrent native captures at its quota", async () => {
  const server = await startStaticServer(fixtures)
  const loaded = await launchChromeWithExtension(extension)
  try {
    const page = await loaded.context.newPage()
    await configure(page, loaded.extensionId, server.url)
    await page.goto(server.url)
    await page.bringToFront()
    const burst = await Promise.all(["native-1", "native-2", "native-3"].map(async (id) =>
      ({ id, reply: await request(page, "capture", id) })))
    let rejected = 0
    for (const { id, reply } of burst) {
      if (typeof reply === "object" && reply !== null && "reviewDesk" in reply && reply.reviewDesk === "capture-failed") {
        expect(reply).toEqual({ reviewDesk: "capture-failed", id, error: expect.stringContaining("MAX_CAPTURE_VISIBLE_TAB_CALLS_PER_SECOND") })
        rejected++
      } else {
        picture(reply, id)
      }
    }
    expect(rejected).toBe(1)
  } finally {
    await loaded.close()
    await server.close()
  }
})

test("the installation probe reports the matching capture or refusal on all three origins", async () => {
  const fixtures = await startService("packages/test-kit/browser/extension-install/serve.ts")
  try {
    const { origins } = Schema.decodeUnknownSync(Schema.Struct({
      origins: Schema.Struct({ app: Schema.String, content: Schema.String, unrelated: Schema.String }),
    }))(fixtures.line)
    const loaded = await launchChromeWithExtension(extension)
    try {
      const page = await loaded.context.newPage()
      await configure(page, loaded.extensionId, origins.app)
      for (const [role, origin] of Object.entries(origins)) {
        await page.goto(origin)
        const response = page.waitForResponse(origin + "/report")
        await page.getByRole("button", { name: "Request capture" }).click()
        const received = await response
        expect(received.status()).toBe(204)
        const report = decodeReport(received.request().postData() ?? "")
        if (role === "app") {
          expect(report.reply).toBe("captured")
          expect(report.image?.bytes).toBeGreaterThan(0)
          expect(report.image?.width).toBeGreaterThan(0)
          expect(report.image?.height).toBeGreaterThan(0)
        } else {
          expect(report).toMatchObject({ reply: "refused", image: null })
        }
      }
    } finally {
      await loaded.close()
    }
  } finally {
    await fixtures.stop()
  }
})
