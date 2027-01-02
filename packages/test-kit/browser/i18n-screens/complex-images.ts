import type { Language } from "@easter-review-desk/domain-schemas/domain-schemas"
import type { Mode } from "@easter-review-desk/theme-registry/theme-registry"
import { expect, type Page } from "@playwright/test"
import { complexExamples } from "../../fixtures/i18n-screens/complex.ts"
import { controlPixels, controlSurface } from "./control-images.ts"

export async function observeRecording(page: Page) {
  await page.addInitScript(() => {
    document.addEventListener("loadstart", event => {
      const video = event.target
      if (!(video instanceof HTMLVideoElement)) return
      const presented: VideoFrameRequestCallback = (_, frame) => {
        video.dataset.presentedFrame = String(frame.mediaTime)
        video.dataset.presentedIndex = String(Math.round(frame.mediaTime * 24))
        video.requestVideoFrameCallback(presented)
      }
      video.requestVideoFrameCallback(presented)
    }, true)
  })
}

export async function complexImage(page: Page, language: Language, mode: Mode) {
  await controlSurface(page, language, mode)
  const examples = page.locator("[data-example]")
  await expect(examples).toHaveCount(complexExamples.length)
  expect(await examples.evaluateAll(elements => elements.map(element => element.getAttribute("data-example"))))
    .toEqual(complexExamples)
  const video = page.locator('[data-example="media-player"] video')
  await expect(video).toBeVisible()
  await video.scrollIntoViewIfNeeded()
  await expect(video).toHaveAttribute("data-presented-frame", "0")
  const frame = await video.evaluate(async element => {
    if (!(element instanceof HTMLVideoElement)) throw new Error("Missing video element")
    if (element.error) throw new Error(element.error.message)
    if (element.readyState < element.HAVE_CURRENT_DATA) {
      await new Promise<void>((resolve, reject) => {
        const events = new AbortController()
        const options = { signal: events.signal }
        element.addEventListener("loadeddata", () => {
          events.abort()
          resolve()
        }, options)
        element.addEventListener("error", () => {
          events.abort()
          reject(new Error("Could not load the sample recording"))
        }, options)
      })
    }
    return { position: element.currentTime, duration: element.duration, paused: element.paused }
  })
  expect(frame).toEqual({ position: 0, duration: 8, paused: true })
  return controlPixels(page, 0)
}
