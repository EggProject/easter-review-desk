import { execFileSync } from "node:child_process"
import { join, resolve } from "node:path"
import { chromium, expect, type BrowserContext, type Page } from "@playwright/test"
import { desk, deskPort, htmlPort } from "./service.ts"

declare const chrome: {
  storage: { local: { get(key: string): Promise<Record<string, unknown>> } }
}

export const viewport = { width: 1400, height: 1300 }

async function options(context: BrowserContext, id: string) {
  const page = await context.newPage()
  await page.goto("chrome-extension://" + id + "/options.html")
  const input = page.getByLabel("A Desk szerver címe")
  await input.fill(desk)
  await page.getByRole("button", { name: "Mentés" }).click()
  await expect.poll(() => page.evaluate(async () =>
    (await chrome.storage.local.get("deskServerUrl")).deskServerUrl)).toBe(desk)
  await page.reload()
  await expect(input).toHaveValue(desk)
  await page.close()
}

export async function regular(folder: string, flag: string) {
  const executablePath = chromium.executablePath()
  const version = execFileSync(executablePath, ["--version"], { encoding: "utf8" }).trim()
  expect(version).toContain("Chrome for Testing")
  console.log(version)
  const path = resolve(import.meta.dirname, "../../../../docs/extension/product/.output/chrome-mv3")
  const context = await chromium.launchPersistentContext(join(folder, "regular"), {
    executablePath, headless: false, viewport, deviceScaleFactor: 1, ignoreDefaultArgs: ["--disable-extensions"],
    args: ["--load-extension=" + path, ...flag ? [flag] : []],
  })
  try {
    const worker = context.serviceWorkers()[0] ?? await context.waitForEvent("serviceworker")
    await options(context, new URL(worker.url()).hostname)
    return context
  } catch (error) {
    await context.close()
    throw error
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
