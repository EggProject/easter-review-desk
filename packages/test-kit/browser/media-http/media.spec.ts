import { join } from "node:path"
import { fileURLToPath } from "node:url"
import { expect, test } from "@playwright/test"
import { startService } from "../../src/browser/service.ts"

const suiteFolder = fileURLToPath(new URL(".", import.meta.url))
const evidenceScreenshot = fileURLToPath(new URL("../../../../docs/evidence/issue-33/served-media.png", import.meta.url))

interface ServeLine {
  readonly url: string
  readonly png: string
  readonly video: string
}

function isServeLine(value: unknown): value is ServeLine {
  if (typeof value !== "object" || value === null) return false
  const entries = Object.entries(value)
  const field = (name: string): unknown => entries.find(([key]) => key === name)?.[1]
  return typeof field("url") === "string" && typeof field("png") === "string" && typeof field("video") === "string"
}

test("opens the served picture and seeks the recording to the third second", async ({ page }) => {
  const service = await startService("apps/server/test/http/media/serve.ts")
  try {
    if (!isServeLine(service.line)) throw new Error(`unexpected serve line: ${JSON.stringify(service.line)}`)
    const { url, png, video } = service.line
    await page.route(`${url}/probe/**`, (route) => {
      const name = new URL(route.request().url()).pathname.replace(/^\/probe\//, "")
      return route.fulfill({ path: join(suiteFolder, name) })
    })
    await page.goto(`${url}/probe/index.html?kep=${png}&felvetel=${video}`)

    await expect(page.locator("#picture-size")).toHaveText("400 × 300")

    await page.locator("#play").click()
    await page.waitForFunction(() => {
      const recording = document.getElementById("recording")
      return recording instanceof HTMLVideoElement && !recording.paused && recording.currentTime > 0
    })
    const playingAt = await page.evaluate(() => {
      const recording = document.getElementById("recording")
      if (!(recording instanceof HTMLVideoElement)) throw new Error("no recording element")
      return recording.currentTime
    })
    await page.waitForFunction(
      (before) => {
        const recording = document.getElementById("recording")
        return recording instanceof HTMLVideoElement && recording.currentTime > before
      },
      playingAt,
    )
    await expect(page.locator("#recording-state")).toHaveText("lejátszás")

    await page.locator("#jump").click()
    await expect(page.locator("#recording-state")).toHaveText("megállítva")
    await expect(page.locator("#frame-check")).toHaveAttribute("data-state", "done")
    const state = await page.evaluate(() => {
      const recording = document.getElementById("recording")
      if (!(recording instanceof HTMLVideoElement)) throw new Error("no recording element")
      return { paused: recording.paused, currentTime: recording.currentTime }
    })
    expect(state.paused).toBe(true)
    expect(state.currentTime).toBeCloseTo(3, 3)

    const psnrs = await page.evaluate(() => {
      const read = (id: string): number => {
        const element = document.getElementById(id)
        if (!(element instanceof HTMLElement) || element.dataset.psnr === undefined) {
          throw new Error(`no measured value: ${id}`)
        }
        return Number(element.dataset.psnr)
      }
      return { at2: read("psnr-2"), at3: read("psnr-3"), at4: read("psnr-4") }
    })
    expect(psnrs.at3).toBeGreaterThanOrEqual(40)
    expect(psnrs.at2).toBeLessThanOrEqual(25)
    expect(psnrs.at4).toBeLessThanOrEqual(25)

    await page.screenshot({ path: evidenceScreenshot })
  } finally {
    await service.stop()
  }
})
