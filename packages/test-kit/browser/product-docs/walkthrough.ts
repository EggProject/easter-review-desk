import { openEvents } from "../live-page-submit/event-log.ts"
import { rendered, matches } from "@easter-review-desk/browser-harness/browser/rendered"
import { config as defaults } from "@easter-review-desk/browser-harness/config"
import { execFileSync } from "node:child_process"
import { submissionsRoutes } from "@easter-review-desk/http-contract/submissions/group"
import { docs, options } from "./config.ts"
import { chromium, expect, type Page } from "@playwright/test"
import { readBuild } from "@easter-review-desk/browser-harness/browser/extension-install/chrome/build-folder"
import { chooseLinuxFolder, desktopClick } from "@easter-review-desk/browser-harness/browser/extension-install/linux/linux"
import { waitForTarget } from "../live-page-marks/panel.ts"
import { waitForProfile } from "@easter-review-desk/browser-harness/browser/extension-install/chrome/profile"
import { meta, member } from "../../test/docs/examples.ts"
import { configureDesk } from "../live-page-submit/harness.ts"
import { readServiceSnapshot } from "../live-page-submit/inventory.ts"

const { product, viewport } = options

export async function launch(profile: string) {
  const executablePath = process.env.REVIEW_DESK_CHROME_FOR_TESTING
  if (process.platform !== "linux" || !process.env.DISPLAY || !executablePath) throw new Error("Linux Xvfb and Chrome for Testing required")
  const version = execFileSync(executablePath, ["--version"], { encoding: "utf8" })
  expect(version).toContain("Chrome for Testing")
  console.log(version)
  return chromium.launchPersistentContext(profile, {
    executablePath, headless: defaults.rendering.headless, viewport: null, ignoreDefaultArgs: ["--disable-extensions"],
    args: options.args,
  })
}

export async function install(page: Page, profile: string, signal: AbortSignal) {
  const build = await readBuild(product)
  await page.goto("chrome://extensions/")
  const mode = page.locator("#devMode")
  await expect(mode).toHaveAttribute("aria-checked", "false")
  await mode.click()
  await page.getByRole("button", { name: "Load unpacked" }).click()
  await chooseLinuxFolder(product, signal)
  const card = page.locator("extensions-item").filter({ hasText: build.name })
  await card.locator("#detailsButton").click()
  await page.waitForURL(/^chrome:\/\/extensions\/\?id=[a-p]{32}$/)
  const id = new URL(page.url()).searchParams.get("id")
  if (!id) throw new Error("Missing extension ID")
  const pin = page.locator("extensions-toggle-row").filter({ hasText: "Pin to toolbar" }).locator("cr-toggle")
  console.log("Pin to toolbar before installation check", await pin.getAttribute("aria-checked"))
  if (await pin.getAttribute("aria-checked") === "false") await pin.click()
  await expect(pin).toHaveAttribute("aria-checked", "true")
  expect(await waitForProfile(profile, id)).toEqual({ developerMode: true, extensions: [id] })
  console.log({ build, product, id, developerMode: true })
  return id
}

async function shot(page: Page, name: string) {
  await page.evaluate(() => document.fonts.ready.then(() => true))
  expect(await page.evaluate(() => [innerWidth, innerHeight, devicePixelRatio])).toEqual([viewport.width, viewport.height, docs.deviceScaleFactor])
  const path = options.scene(name)
  await page.screenshot({ path, animations: defaults.rendering.animations })
  console.log(path, page.url())
}

export async function review(page: Page, url: string, id: string, reviewId: string) {
  await configureDesk(page.context(), id, url)
  await page.setViewportSize(viewport)
  await page.goto(url)
  await expect(page.locator('section[aria-label="Várakozók"]')).toContainText(meta.title)
  // Until its end the splash covers the Desk and keeps the keys from it.
  await page.locator("#splash").waitFor({ state: "detached" })
  await shot(page, "inbox")
  await page.keyboard.press("Enter")
  const iframe = page.locator("iframe").first()
  await page.getByRole("button", { name: "390 px" }).click()
  await expect(iframe).toHaveCSS("width", "390px")
  await page.getByRole("button", { name: "Illesztés" }).click()
  expect(await rendered(iframe, () => iframe.evaluate(el => el.clientWidth), value => value > options.fitWidthPx)).toBeGreaterThan(options.fitWidthPx)
  const target = iframe.contentFrame().getByText("Fizetés")
  await expect(target).toBeVisible()
  const opened = page.context().waitForEvent("page")
  await page.getByRole("button", { name: /megnyitása új fülön/ }).click()
  const tab = await opened
  await tab.waitForURL(url + "/html/" + reviewId + "/1/" + member)
  await expect(tab.getByText("Fizetés")).toBeVisible()
  console.log("Új fülön", tab.url())
  await page.bringToFront()
  await page.getByRole("button", { name: "Jelölés rajzolása" }).click()
  expect(await rendered(iframe.contentFrame().locator("html"), () => iframe.contentFrame().locator("html").evaluate(el => el.style.touchAction), matches("none"))).toBe("none")
  await target.click()
  const note = "A gombon is szerepeljen a végösszeg."
  await page.getByRole("textbox", { name: "Mit látsz itt?" }).fill(note)
  await page.getByRole("button", { name: "Mentés", exact: true }).click()
  await expect(page.getByRole("listitem").filter({ hasText: note }).getByRole("button", { name: /jelölés képe/ })).toBeVisible()
  await shot(page, "html")
  return tab
}

export async function submissions(page: Page, tab: Page, url: string, id: string, signal: AbortSignal) {
  await tab.bringToFront()
  const width = await tab.evaluate(() => innerWidth)
  await desktopClick("Review Desk", signal)
  expect(await rendered(tab, () => tab.evaluate(() => innerWidth), value => value < width)).toBeLessThan(width)
  const session = await tab.context().newCDPSession(tab)
  const panel = "chrome-extension://" + id + "/sidepanel.html"
  await waitForTarget(session, panel)
  expect((await session.send("Target.getTargets")).targetInfos.map(info => info.url)).toContain(panel)
  await session.detach()
  console.log("Pinned toolbar action opened docked panel", panel)
  const notes = ["Legyen hangsúlyosabb a végösszeg.", "Jelenjen meg a fizetési mód."]
  await desktopClick("Jelölés rajzolása", signal)
  for (const [index, note] of notes.entries()) {
    await tab.locator(index === 0 ? "h2" : "button").click()
    await desktopClick("Megjegyzés", signal)
    execFileSync("xdotool", ["type", note])
    const commits = await openEvents(url)
    try {
      await desktopClick("Beküldés", signal)
      await commits.received(2)
      expect((await readServiceSnapshot(url)).submissions.map(s => s.marks[0]?.note)).toContain(note)
    } finally {
      await commits.close()
    }
  }
  await desktopClick("Close side panel", signal)
  const { submissions } = await readServiceSnapshot(url)
  expect(submissions).toHaveLength(2)
  const assigned = submissions.find(s => s.marks[0]?.note === notes[1])
  if (!assigned) throw new Error("Missing second submission")
  const assignment = url + submissionsRoutes.assign.replace(":submissionId", encodeURIComponent(assigned.id))
  const response = await page.request.patch(assignment, {
    data: { sessionId: meta.sessionId, issueKey: meta.issueKey },
  })
  expect(response.status()).toBe(200)
  console.log("submissions", submissions.map(s => s.id), "PATCH", assignment, response.status())
  await tab.close()
  await page.getByRole("button", { name: "Beküldések", exact: true }).click()
  for (const [index, name] of ["Nem hozzárendelt", "Hozzárendelt"].entries()) {
    const group = page.getByRole("region", { name, exact: true })
    await expect(group.locator("figcaption")).toHaveText(notes[index] ?? "")
    expect(await rendered(page, () => group.locator("img").evaluate(el => el instanceof HTMLImageElement && el.naturalWidth > 0), matches(true))).toBe(true)
  }
  await expect(page.getByRole("region", { name: "Hozzárendelt", exact: true })).toContainText(meta.issueKey)
  await shot(page, "submissions")
}
