import { execFileSync } from "node:child_process"
import { mkdir, readFile, writeFile } from "node:fs/promises"
import { join } from "node:path"
import { fileURLToPath } from "node:url"
import { expect, type Browser, type Page } from "@playwright/test"
import { callSend, decodeSend, withSendWire } from "../../../../apps/mcp/test/tools/review-send/wire.ts"
import { chromeWrapper } from "../desk-open/profile.ts"

const extension = fileURLToPath(new URL("../../../../docs/extension/product/", import.meta.url))
const evidence = new URL("../../../../docs/evidence/issue-70/", import.meta.url)
export const insecureHost = "review-desk.invalid"

export function buildExtension() {
  execFileSync("bun", ["run", "build"], { cwd: extension, stdio: "inherit" })
}

export async function sendReview(
  address: string, profile: string, executable: string, input: Readonly<Record<string, unknown>>, fixtureAddress = address,
) {
  let payload: unknown
  await withSendWire(address, profile, executable, async (wire) => {
    payload = await callSend(wire, input)
  }, fixtureAddress)
  return decodeSend(payload).structuredContent
}

export async function sendChrome(profile: string) {
  const executable = await chromeWrapper(profile)
  const wrapper = await readFile(executable, "utf8")
  const mapped = join(profile, "mapped-chrome")
  await writeFile(mapped, wrapper.replace('"$@"', `'--host-resolver-rules=MAP ${insecureHost} 127.0.0.1' "$@"`), { mode: 0o700 })
  return mapped
}

export async function deskPage(browser: Browser) {
  const pages = browser.contexts().flatMap((context) => context.pages())
  expect(pages).toHaveLength(1)
  const [page] = pages
  if (page === undefined) throw new Error("Missing launched desk page")
  const session = await page.context().newCDPSession(page)
  const { windowId } = await session.send("Browser.getWindowForTarget")
  await session.send("Emulation.setFocusEmulationEnabled", { enabled: false })
  await (await browser.newBrowserCDPSession()).send("Browser.setContentsSize", { windowId, width: 1440, height: 900 })
  await page.emulateMedia({ colorScheme: "light" })
  return page
}

export async function capture(page: Page, name: string) {
  await expect.poll(() => page.evaluate(() => [innerWidth, innerHeight, devicePixelRatio])).toEqual([1440, 900, 2])
  await expect.poll(() => page.getByTestId("image-shot").evaluateAll((images) =>
    images.length > 0 && images.every((image) => image instanceof HTMLImageElement && image.naturalWidth > 0))).toBe(true)
  await page.evaluate(async () => { await document.fonts.ready })
  await mkdir(fileURLToPath(evidence), { recursive: true })
  await page.screenshot({ path: fileURLToPath(new URL(name, evidence)), animations: "disabled", scale: "device" })
}
