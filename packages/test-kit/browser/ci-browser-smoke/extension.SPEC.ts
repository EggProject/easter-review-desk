import { readFile } from "node:fs/promises"
import { fileURLToPath } from "node:url"
import { expect, test } from "@playwright/test"
import { launchChromeWithExtension } from "@easter-review-desk/browser-harness/browser/extension-loader"
import { startStaticServer } from "@easter-review-desk/browser-harness/browser/static-server"
import { captureVisibleTab } from "../chrome-driver/capture.ts"
import { assertSampleColours, parseRecordedColours } from "../chrome-driver/colours.ts"

const driver = new URL("../chrome-driver/", import.meta.url)
const extension = fileURLToPath(new URL("../../dist/browser/extension/", import.meta.url))
const colours = new URL("../../goldens/chrome-driver/capture-colours.json", import.meta.url)

test("the headed MV3 worker captures the reference colours and returns the request ID", async () => {
  const image = process.env.REVIEW_DESK_BROWSER_IMAGE
  const display = process.env.DISPLAY
  if (!image || !display) throw new Error("the pinned browser container and Xvfb display are required")

  const parsed: unknown = JSON.parse(await readFile(colours, "utf8"))
  const recorded = parseRecordedColours(parsed)
  const server = await startStaticServer(fileURLToPath(driver))
  try {
    const loaded = await launchChromeWithExtension(extension)
    try {
      const browser = loaded.context.browser()
      if (browser === null) throw new Error("the headed Chrome context has no browser")
      console.log(`headed Chrome ${JSON.stringify({
        executable: browser.browserType().executablePath(),
        version: browser.version(),
        image,
        desktop: `Xvfb ${display} on ${process.platform}/${process.arch}`,
      })}`)
      const page = await loaded.context.newPage()
      await page.goto(`${server.url}/index.html`)
      await page.bringToFront()
      const id = "chrome-driver-capture"
      const reply = await captureVisibleTab(page, id, recorded)
      expect(reply.answer).toBe("captured")
      expect(reply.id).toBe(id)
      expect(reply.isPng).toBe(true)
      assertSampleColours(reply.colours, recorded)
      console.log(`MV3 capture ${JSON.stringify(reply)}`)
    } finally {
      await loaded.close()
    }
  } finally {
    await server.close()
  }
})
