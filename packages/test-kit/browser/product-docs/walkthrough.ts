import { execFileSync } from "node:child_process"
import { resolve } from "node:path"
import { chromium, expect, type Page } from "@playwright/test"
import { readBuild } from "../../src/browser/extension-install/chrome/build-folder.ts"
import { chooseLinuxFolder, desktopClick } from "../../src/browser/extension-install/linux/linux.ts"
import { readProfileState } from "../../src/browser/extension-install/chrome/profile.ts"
import { meta, member } from "../../test/docs/examples.ts"
import { configureDesk } from "../live-page-submit/harness.ts"
import { readServiceSnapshot } from "../live-page-submit/inventory.ts"

const product = resolve("../../apps/extension/.output/chrome-mv3")
const viewport = { width: 1400, height: 1300 }

export async function launch(profile: string) {
  const executablePath = process.env.REVIEW_DESK_CHROME_FOR_TESTING
  if (process.platform !== "linux" || !process.env.DISPLAY || !executablePath) throw new Error("Linux Xvfb and Chrome for Testing required")
  const version = execFileSync(executablePath, ["--version"], { encoding: "utf8" })
  expect(version).toContain("Chrome for Testing")
  console.log(version)
  return chromium.launchPersistentContext(profile, {
    executablePath, headless: false, viewport: null, ignoreDefaultArgs: ["--disable-extensions"],
    args: ["--window-size=1600,1500", "--force-device-scale-factor=1", "--force-renderer-accessibility", "--lang=en-US"],
  })
}

export async function install(page: Page, profile: string, signal: AbortSignal) {
  const build = await readBuild(product)
  page.setDefaultTimeout(12000)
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
  await expect.poll(() => readProfileState(profile), { timeout: 30000 }).toEqual({ developerMode: true, extensions: [id] })
  console.log({ build, product, id, developerMode: true })
  return id
}

async function shot(page: Page, name: string) {
  await page.evaluate(() => document.fonts.ready.then(() => true))
  expect(await page.evaluate(() => [innerWidth, innerHeight, devicePixelRatio])).toEqual([1400, 1300, 1])
  const path = resolve("../../docs/evidence/issue-87/docs-" + name + ".png")
  await page.screenshot({ path, animations: "disabled" })
  console.log(path, page.url())
}

export async function review(page: Page, url: string, id: string, reviewId: string) {
  await configureDesk(page.context(), id, url)
  await page.setViewportSize(viewport)
  await page.goto(url)
  await expect(page.locator('section[aria-label="Várakozók"]')).toContainText(meta.title)
  await shot(page, "inbox")
  await page.keyboard.press("Enter")
  const iframe = page.locator("iframe").first()
  await page.getByRole("button", { name: "390 px" }).click()
  await expect(iframe).toHaveCSS("width", "390px")
  await page.getByRole("button", { name: "Illesztés" }).click()
  await expect.poll(() => iframe.evaluate(el => el.clientWidth)).toBeGreaterThan(390)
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
  await expect.poll(() => iframe.contentFrame().locator("html").evaluate(el => el.style.touchAction)).toBe("none")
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
  await expect.poll(() => tab.evaluate(() => innerWidth)).toBeLessThan(width)
  const session = await tab.context().newCDPSession(tab)
  const panel = "chrome-extension://" + id + "/sidepanel.html"
  await expect.poll(async () => (await session.send("Target.getTargets")).targetInfos.map(info => info.url)).toContain(panel)
  await session.detach()
  console.log("Pinned toolbar action opened docked panel", panel)
  const notes = ["Legyen hangsúlyosabb a végösszeg.", "Jelenjen meg a fizetési mód."]
  await desktopClick("Jelölés rajzolása", signal)
  for (const [index, note] of notes.entries()) {
    await tab.locator(index === 0 ? "h2" : "button").click()
    await desktopClick("Megjegyzés", signal)
    execFileSync("xdotool", ["type", note])
    await desktopClick("Beküldés", signal)
    await expect.poll(async () => (await readServiceSnapshot(url)).submissions.map(s => s.marks[0]?.note)).toContain(note)
  }
  await desktopClick("Close side panel", signal)
  const { submissions } = await readServiceSnapshot(url)
  expect(submissions).toHaveLength(2)
  const assigned = submissions.find(s => s.marks[0]?.note === notes[1])
  if (!assigned) throw new Error("Missing second submission")
  const assignment = url + "/api/submissions/" + assigned.id + "/assignment"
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
    await expect.poll(() => group.locator("img").evaluate(el => el instanceof HTMLImageElement && el.naturalWidth > 0)).toBe(true)
  }
  await expect(page.getByRole("region", { name: "Hozzárendelt", exact: true })).toContainText(meta.issueKey)
  await shot(page, "submissions")
}
