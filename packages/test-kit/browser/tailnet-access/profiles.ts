import { execFileSync } from "node:child_process"
import { join, resolve } from "node:path"
import { chromium, expect, type BrowserContext, type Page } from "@playwright/test"
import { desk, deskPort, htmlPort } from "./service.ts"

declare const chrome: {
  storage: { local: { get(key: string): Promise<Record<string, unknown>> } }
}

export const viewport = { width: 1400, height: 1300 }

export async function configure(context: BrowserContext) {
  const worker = context.serviceWorkers()[0] ?? await context.waitForEvent("serviceworker")
  const id = new URL(worker.url()).hostname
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

export async function withProfile(folder: string, flag: string, profile: "inbox" | "review",
  use: (context: BrowserContext) => Promise<void>) {
  const executablePath = chromium.executablePath()
  const version = execFileSync(executablePath, ["--version"], { encoding: "utf8" }).trim()
  expect(version).toContain("Chrome for Testing")
  console.log(version)
  const path = resolve(import.meta.dirname, "../../../../apps/extension/.output/chrome-mv3")
  const context = await chromium.launchPersistentContext(join(folder, profile), {
    executablePath, headless: false, viewport, deviceScaleFactor: 1, ignoreDefaultArgs: ["--disable-extensions"],
    args: ["--load-extension=" + path, ...flag ? [flag] : []],
  })
  try {
    await use(context)
  } finally {
    await context.close()
  }
}

async function probe(page: Page, url: string, profile: string, origin: string) {
  await page.bringToFront()
  expect(page.url()).toBe(url)
  const id = crypto.randomUUID()
  const pending = await page.evaluateHandle(async id => {
    const answers: unknown[] = []
    const first = Promise.withResolvers<undefined>()
    function receive(event: MessageEvent<unknown>) {
      const data = event.data
      if (event.source === window && typeof data === "object" && data !== null &&
        "reviewDesk" in data && data.reviewDesk !== "capture") {
        answers.push(data)
        first.resolve(undefined)
      }
    }
    window.addEventListener("message", receive)
    window.postMessage({ reviewDesk: "capture", id }, window.origin === "null" ? "*" : window.origin)
    const timeout = setTimeout(() => { first.reject(new Error("Missing capture reply")) }, 10000)
    try {
      await first.promise
    } finally {
      clearTimeout(timeout)
    }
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

export async function probes(page: Page, bundle: string, profile: "inbox" | "review") {
  expect(new URL(page.url()).origin).toBe(desk)
  const independent = "http://independent.test/"
  await page.context().route(independent, route => route.fulfill({ contentType: "text/html", body: "<p>Independent</p>" }))
  const checks = [await probe(page, page.url(), profile, deskPort)]
  for (const url of [bundle, independent]) {
    const tab = await page.context().newPage()
    await tab.goto(url)
    checks.push(await probe(tab, url, profile, url === bundle ? htmlPort : "independent"))
  }
  return checks
}
