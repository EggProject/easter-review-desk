import { readFile } from "node:fs/promises"
import { fileURLToPath } from "node:url"
import { expect, test } from "@playwright/test"
import { launchChromeWithExtension } from "@easter-review-desk/browser-harness/browser/extension-loader"
import { startStaticServer } from "@easter-review-desk/browser-harness/browser/static-server"
import { captureVisibleTab } from "./capture.ts"
import { assertSampleColours, parseRecordedColours } from "./colours.ts"
import type { RecordedColour } from "./colours.ts"

const suiteFolder = fileURLToPath(new URL(".", import.meta.url))
const extensionFolder = fileURLToPath(new URL("extension/", import.meta.url))
const recordedFile = new URL("../../goldens/chrome-driver/capture-colours.json", import.meta.url)
const captureRequestId = "chrome-driver-capture"

async function readRecordedColours(): Promise<readonly RecordedColour[]> {
  const parsed: unknown = JSON.parse(await readFile(recordedFile, "utf8"))
  return parseRecordedColours(parsed)
}

function differentColour(colour: string): string {
  return colour === "#000000" ? "#ffffff" : "#000000"
}

test("records the headed desktop environment of the pinned container", async () => {
  const display = process.env.DISPLAY
  if (display === undefined) throw new Error("DISPLAY is not set")
  const image = process.env.REVIEW_DESK_BROWSER_IMAGE
  if (image === undefined) throw new Error("REVIEW_DESK_BROWSER_IMAGE is not set")
  const loaded = await launchChromeWithExtension(extensionFolder)
  try {
    const browser = loaded.context.browser()
    if (browser === null) throw new Error("the headed chrome has no browser session")
    const record = {
      display,
      environment: "Xvfb in the pinned container",
      chrome: browser.browserType().executablePath(),
      version: browser.version(),
      platform: `${process.platform}/${process.arch}`,
      image,
      evidence:
        "the OS notification, the application window and the side panel evidence of later issues use this environment",
    }
    console.log(`chrome-driver headed environment ${JSON.stringify(record)}`)
    expect(record.display).not.toBe("")
  } finally {
    await loaded.close()
  }
})

test("loads the test extension in a separate profile and lists its service worker", async () => {
  const loaded = await launchChromeWithExtension(extensionFolder)
  try {
    const expectedUrl = `chrome-extension://${loaded.extensionId}/worker.js`
    const listed = loaded.context.serviceWorkers().some((worker) => worker.url() === expectedUrl)
    if (!listed) {
      await loaded.context.waitForEvent("serviceworker", { predicate: (worker) => worker.url() === expectedUrl })
    }
    expect(loaded.context.serviceWorkers().map((worker) => worker.url())).toContain(expectedUrl)
  } finally {
    await loaded.close()
  }
})

test("answers a capture request with the same id and a png of the recorded colours", async () => {
  const recorded = await readRecordedColours()
  const server = await startStaticServer(suiteFolder)
  try {
    const loaded = await launchChromeWithExtension(extensionFolder)
    try {
      const page = await loaded.context.newPage()
      await page.goto(`${server.url}/index.html`)
      await page.bringToFront()
      const reply = await captureVisibleTab(page, captureRequestId, recorded)
      expect(reply.answer).toBe("captured")
      expect(reply.id).toBe(captureRequestId)
      expect(reply.isPng).toBe(true)
      assertSampleColours(reply.colours, recorded)
    } finally {
      await loaded.close()
    }
  } finally {
    await server.close()
  }
})

test("fails the colour comparison for a wrong recorded colour", async () => {
  const recorded = await readRecordedColours()
  const server = await startStaticServer(suiteFolder)
  try {
    const loaded = await launchChromeWithExtension(extensionFolder)
    try {
      const page = await loaded.context.newPage()
      await page.goto(`${server.url}/index.html`)
      await page.bringToFront()
      const reply = await captureVisibleTab(page, captureRequestId, recorded)
      const wrong = recorded.map((entry, index) =>
        index === 0 ? { ...entry, colour: differentColour(entry.colour) } : entry,
      )
      expect(() => {
        assertSampleColours(reply.colours, wrong)
      }).toThrow()
    } finally {
      await loaded.close()
    }
  } finally {
    await server.close()
  }
})
