import { execFileSync } from "node:child_process"
import { readdir, readFile, writeFile } from "node:fs/promises"
import { join, resolve } from "node:path"
import { chromium, expect, type BrowserContext, type Page } from "@playwright/test"
import { desk, deskPort, htmlPort } from "./service.ts"

declare const chrome: {
  storage: { local: { get(key: string): Promise<Record<string, unknown>> } }
}

export const viewport = { width: 1400, height: 1300 }

async function options(context: BrowserContext, id: string, save: boolean) {
  const page = await context.newPage()
  await page.goto("chrome-extension://" + id + "/options.html")
  const input = page.getByLabel("A Desk szerver címe")
  if (save) {
    await input.fill(desk)
    await page.getByRole("button", { name: "Mentés" }).click()
    await expect.poll(() => page.evaluate(async () =>
      (await chrome.storage.local.get("deskServerUrl")).deskServerUrl)).toBe(desk)
    await page.reload()
    await expect(input).toHaveValue(desk)
  } else {
    await expect.poll(async () => new URL(await input.inputValue()).origin).toBe(desk)
  }
  await page.close()
}

export async function regular(folder: string, flag: string) {
  const executablePath = chromium.executablePath()
  const version = execFileSync(executablePath, ["--version"], { encoding: "utf8" }).trim()
  expect(version).toContain("Chrome for Testing")
  console.log(version)
  const chrome = join(folder, "chrome")
  await writeFile(chrome, '#!/bin/sh\nexec "' + executablePath +
    '" --no-sandbox --remote-debugging-port=0 --disable-background-mode --force-device-scale-factor=1 ' + flag + ' "$@"\n',
  { mode: 0o700 })
  const context = await chromium.launchPersistentContext(join(folder, "regular"), {
    executablePath, headless: false, viewport, deviceScaleFactor: 1, ignoreDefaultArgs: ["--disable-extensions"],
    args: ["--enable-unsafe-extension-debugging", ...flag ? [flag] : []],
  })
  try {
    const browser = context.browser()
    if (!browser) throw new Error("Missing browser")
    const session = await browser.newBrowserCDPSession()
    const path = resolve(import.meta.dirname, "../../../../docs/extension/product/.output/chrome-mv3")
    const { id } = await session.send("Extensions.loadUnpacked", { path })
    await options(context, id, true)
    return { context, id, chrome }
  } catch (error) {
    await context.close()
    throw error
  }
}

export async function withApp(folder: string, extension: string, reviewId: string, run: (page: Page) => Promise<string>) {
  const root = join(folder, ".cache", "review-desk")
  const profiles = (await readdir(root)).filter(name => name.startsWith("desk-"))
  expect(profiles).toHaveLength(1)
  const [port] = (await readFile(join(root, profiles[0] ?? "", "DevToolsActivePort"), "utf8")).split("\n")
  if (!port || !/^\d+$/.test(port)) throw new Error("Missing app port")
  const browser = await chromium.connectOverCDP("http://127.0.0.1:" + port)
  try {
    const page = browser.contexts().flatMap(context => context.pages())[0]
    if (!page) throw new Error("Missing app page")
    await page.waitForURL(url => url.origin === desk && url.searchParams.get("review") === reviewId)
    await page.setViewportSize(viewport)
    await options(page.context(), extension, false)
    return await run(page)
  } finally {
    await (await browser.newBrowserCDPSession()).send("Browser.close")
    await browser.close()
  }
}

async function probe(page: Page, url: string, profile: string, origin: string) {
  await page.bringToFront()
  expect(page.url()).toBe(url)
  const id = crypto.randomUUID()
  const pending = await page.evaluateHandle(async id => {
    const answers: unknown[] = []
    function receive(event: MessageEvent<unknown>) {
      const data = event.data
      if (event.source === window && typeof data === "object" && data !== null &&
        "reviewDesk" in data && data.reviewDesk !== "capture") answers.push(data)
    }
    window.addEventListener("message", receive)
    window.postMessage({ reviewDesk: "capture", id }, window.origin === "null" ? "*" : window.origin)
    const deadline = performance.now() + 10000
    while (!answers.length && performance.now() < deadline) await new Promise(resolve => setTimeout(resolve, 50))
    if (!answers.length) throw new Error("Missing capture reply")
    return { answers, stop: () => { window.removeEventListener("message", receive) } }
  }, id)
  const bytes = await pending.evaluate(async ({ answers }) => {
    const reply = answers[0]
    if (!reply || typeof reply !== "object" || !("dataUrl" in reply) || typeof reply.dataUrl !== "string") return 0
    if (!reply.dataUrl.startsWith("data:image/png;base64,iVBORw0KGgo")) throw new Error("Invalid PNG")
    const image = new Image()
    image.src = reply.dataUrl
    await image.decode()
    return atob(reply.dataUrl.slice("data:image/png;base64,".length)).length
  })
  return async () => {
    expect(page.url()).toBe(url)
    const replies = await pending.evaluate(({ answers, stop }) => {
      stop()
      return answers
    })
    if (origin === deskPort) {
      expect(replies).toHaveLength(1)
      expect(replies[0]).toMatchObject({ reviewDesk: "captured", id })
      expect(bytes).toBeGreaterThan(0)
    } else {
      expect(replies).toStrictEqual([{ reviewDesk: "refused", id }])
      expect(bytes).toBe(0)
      await page.close()
    }
    console.log(profile, origin, bytes ? "captured" : "refused", bytes, "bytes")
  }
}

export async function probes(page: Page, bundle: string, independent: string, profile: string) {
  expect(new URL(page.url()).origin).toBe(desk)
  const checks = [await probe(page, page.url(), profile, deskPort)]
  for (const url of [bundle, independent]) {
    const tab = await page.context().newPage()
    await tab.goto(url)
    checks.push(await probe(tab, url, profile, url === bundle ? htmlPort : "independent"))
  }
  return checks
}
