import { execFileSync } from "node:child_process"
import { mkdtemp, readFile, rm } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { fileURLToPath } from "node:url"
import { inspect } from "node:util"
import { chromium, expect, test } from "@playwright/test"
import { startService } from "../../src/browser/service.ts"
import { buildWeb } from "../app-shell/bundle.ts"
import { request } from "../extension-capture/messages.ts"
import { extension, startApp } from "./browser.ts"
import { expectPicture } from "./picture.ts"

const product = fileURLToPath(new URL("../../../../docs/extension/product/", import.meta.url))
const evidence = fileURLToPath(new URL("../../../../docs/evidence/issue-68/", import.meta.url))

test.setTimeout(90000)
test.beforeAll(() => {
  buildWeb()
  execFileSync("bun", ["run", "build"], { cwd: product, stdio: "inherit" })
})

test("opens and reopens the headed Desk app, captures the Desk origin, and refuses both foreign origins", async () => {
  const fixture = await startService("packages/test-kit/browser/chrome-app-launch/serve.ts")
  const profile = await mkdtemp(join(tmpdir(), "review-desk-app-"))
  const errors: unknown[] = []
  try {
    const manifest: unknown = JSON.parse(await readFile(join(extension, "manifest.json"), "utf8"))
    if (typeof manifest !== "object" || manifest === null || !("version" in manifest) || typeof manifest.version !== "string") {
      throw new Error("The product extension manifest does not declare a version")
    }
    const { version } = manifest
    const origins = fixture.line
    if (typeof origins !== "object" || origins === null ||
        !("app" in origins) || typeof origins.app !== "string" ||
        !("content" in origins) || typeof origins.content !== "string" ||
        !("unrelated" in origins) || typeof origins.unrelated !== "string") {
      throw new Error("Expected three fixture origins")
    }
    const { app, content, unrelated } = origins
    const urls = [app, content, unrelated].map((origin) => new URL(origin))
    expect(new Set(urls.map(({ port }) => port)).size).toBe(3)
    expect(urls.map(({ protocol, hostname }) => [protocol, hostname])).toEqual(
      Array.from({ length: 3 }, () => ["http:", "127.0.0.1"]),
    )
    expect(process.env.DISPLAY).toBeTruthy()
    expect(process.env.REVIEW_DESK_BROWSER_IMAGE).toBeTruthy()

    for (const launch of ["first launch", "reopen"]) {
      await test.step(launch, async () => {
        const opened = await startApp(app, profile)
        const { browser, context, page, extensionId } = opened
        try {
          expect(browser.version()).toBe("160.0.8195.19")
          console.log(`${launch}: ${chromium.executablePath()} ${browser.version()} ${process.platform}/${process.arch}`)
          const browserSession = await browser.newBrowserCDPSession()
          const pageSession = await context.newCDPSession(page)
          const { windowId } = await pageSession.send("Browser.getWindowForTarget")
          await browserSession.send("Browser.setContentsSize", { windowId, width: 1440, height: 900 })
          await expect(page).toHaveURL(`${app}/`)
          await expect(page.locator('section[aria-label="Várakozók"] [data-slot="item-title"]').first()).toBeVisible()
          await page.bringToFront()
          await expect.poll(() => page.evaluate(() => [innerWidth, innerHeight, devicePixelRatio])).toEqual([1440, 900, 2])
          const previous = await page.evaluate(() => {
            const value = localStorage.getItem("launch-profile-probe")
            localStorage.setItem("launch-profile-probe", "same-profile")
            return value
          })
          expect(previous, "the dedicated Chrome profile persists across the two launches").toBe(launch === "first launch" ? null : "same-profile")
          if (launch === "reopen") await page.screenshot({ path: join(evidence, "app-window.png"), scale: "device" })

          await page.goto(`${app}/measure`)
          await page.bringToFront()
          await expect(page.locator("#target")).toBeVisible()
          const hello = `${launch}-hello`
          expect(await request(page, "hello", hello)).toEqual({ reviewDesk: "ready", id: hello, version })
          const workerUrl = `chrome-extension://${extensionId}/background.js`
          await expect.poll(async () => (await browserSession.send("Target.getTargets")).targetInfos)
            .toContainEqual(expect.objectContaining({ type: "service_worker", url: workerUrl }))
          const worker = context.serviceWorkers().find((candidate) => candidate.url() === workerUrl) ??
            await context.waitForEvent("serviceworker", { predicate: (candidate) => candidate.url() === workerUrl })
          const windows: unknown = await worker.evaluate("chrome.windows.getAll({populate: true})")
          expect(windows, "Chrome app mode suppresses the tab strip and address bar").toEqual([
            expect.objectContaining({ type: "app", focused: true, tabs: [expect.objectContaining({ active: true })] }),
          ])
          const capture = `${launch}-capture`
          const dataUrl = await expectPicture(page, await request(page, "capture", capture), capture)

          for (const [origin, name, title] of [
            [content, "content", "Isolated HTML content"],
            [unrelated, "unrelated", "Unrelated page"],
          ] as const) {
            await page.goto(origin)
            await page.bringToFront()
            await expect(page).toHaveTitle(title)
            await expect.poll(() => page.evaluate(() => window.top === window && document.hasFocus())).toBe(true)
            const id = `${launch}-${name}`
            expect(await request(page, "capture", id), `refusal from ${origin}`).toEqual({ reviewDesk: "refused", id })
          }
          if (launch === "reopen") {
            await page.setContent('<img alt="Captured Desk viewport" style="position:fixed;inset:0;width:100vw;height:100vh">')
            await page.locator("img").evaluate(async (img, source) => {
              if (!(img instanceof HTMLImageElement)) throw new Error("Capture image missing")
              img.src = source
              await img.decode()
            }, dataUrl)
            await page.screenshot({ path: join(evidence, "app-extension.png"), scale: "device" })
          }
          await browserSession.send("Target.closeTarget", { targetId: (await pageSession.send("Target.getTargetInfo")).targetInfo.targetId })
          await opened.closed
        } catch (error) {
          errors.push(error)
        } finally {
          await opened.stop()
        }
      })
      if (errors.length > 0) break
    }
  } catch (error) {
    errors.push(error)
  }
  await fixture.stop().catch((error: unknown) => { errors.push(error) })
  await rm(profile, { recursive: true, force: true, maxRetries: 3 }).catch((error: unknown) => { errors.push(error) })
  if (errors.length === 1) throw errors[0]
  if (errors.length > 1) {
    const detail = errors.map((error) => error instanceof Error ? error.message : inspect(error)).join("\n")
    throw new AggregateError(errors, `Chrome app launch or cleanup failed: ${detail}`, { cause: errors[0] })
  }
})
