import { rendered, matches as sameValue } from "../../../src/browser/rendered.ts"
import { expect, type Locator, type Page } from "@playwright/test"
import { video } from "../../../fixtures/prototype-parity/ordinary-viewers/video.ts"
import * as golden from "../../../goldens/prototype-parity/ordinary-viewers/video.ts"
import { parityScene, type Fault, type Fixtures } from "./scenes.ts"

const player = (page: Page): Locator => page.locator("video")

/** The recording has shown a real frame: decoded data, a size, a presented frame and more than one colour. */
async function frameFacts(page: Page) {
  return player(page).evaluate((node) => {
    if (!(node instanceof HTMLVideoElement)) throw new Error("Expected the recording")
    const canvas = document.createElement("canvas")
    canvas.width = 16
    canvas.height = 9
    const context = canvas.getContext("2d")
    if (!context || node.videoWidth === 0) return { loaded: false, drawn: false, multicolour: false }
    context.drawImage(node, 0, 0, canvas.width, canvas.height)
    const { data } = context.getImageData(0, 0, canvas.width, canvas.height)
    const colours = new Set<string>()
    for (let i = 0; i < data.length; i += 4) colours.add(`${String(data[i])},${String(data[i + 1])},${String(data[i + 2])}`)
    const quality = node.getVideoPlaybackQuality()
    return {
      loaded: node.readyState >= HTMLMediaElement.HAVE_CURRENT_DATA && !node.seeking,
      drawn: quality.totalVideoFrames > quality.droppedVideoFrames,
      multicolour: colours.size > 1,
    }
  })
}

async function videoFacts(page: Page) {
  const state = await player(page).evaluate((node) => {
    if (!(node instanceof HTMLVideoElement)) throw new Error("Expected the recording")
    return {
      width: node.videoWidth, height: node.videoHeight, duration: node.duration, paused: node.paused,
      time: node.currentTime, visible: node.checkVisibility({ checkOpacity: true, checkVisibilityCSS: true }),
    }
  })
  return {
    frame: await frameFacts(page), ...state,
    seek: await page.getByRole("slider").count(),
    timestamps: await page.getByRole("group", { name: "Idővonal" }).getByRole("button").evaluateAll(
      (nodes) => nodes.map((node) => node.getAttribute("aria-label")),
    ),
  }
}

const faults: readonly Fault[] = [
  {
    name: "a recording seeked away from the first frame",
    apply: async (page) => {
      await player(page).evaluate((node) => new Promise<void>((resolve) => {
        if (!(node instanceof HTMLVideoElement)) throw new Error("Expected the recording")
        node.addEventListener("seeked", () => { resolve() }, { once: true })
        node.currentTime = 2.5
      }))
    },
    restore: async (page) => {
      await player(page).evaluate((node) => new Promise<void>((resolve) => {
        if (!(node instanceof HTMLVideoElement)) throw new Error("Expected the recording")
        node.addEventListener("seeked", () => { resolve() }, { once: true })
        node.currentTime = 0
      }))
    },
    changes: ["pixels", "facts"],
  },
  {
    name: "a wrong timestamp label",
    apply: (page) => page.getByRole("group", { name: "Idővonal" }).getByRole("button").first()
      .evaluate((node) => { node.setAttribute("aria-label", "1. jelölés, 0:02,0") }),
    restore: (page) => page.getByRole("group", { name: "Idővonal" }).getByRole("button").first()
      .evaluate((node, label) => { node.setAttribute("aria-label", label) }, video.timestamps[0].label),
    changes: ["facts"],
  },
  {
    name: "a hidden recording",
    apply: (page) => player(page).evaluate((node) => { node.style.visibility = "hidden" }),
    restore: (page) => player(page).evaluate((node) => { node.style.visibility = "" }),
    changes: ["pixels", "facts"],
  },
]

export async function videoScene(fixtures: Fixtures) {
  const frame = { loaded: true, drawn: true, multicolour: true }
  await parityScene(fixtures, {
    filename: video.filename, sample: video.sample, sessions: golden.sessions, rectangles: golden.rectangles[video.filename],
    ready: async (page) => {
      expect(await rendered(page, () => frameFacts(page), sameValue(frame))).toEqual(frame)
      await expect(page.getByRole("group", { name: "Idővonal" }).getByRole("button")).toHaveCount(video.timestamps.length)
    },
    act: () => Promise.resolve(),
    facts: videoFacts,
    expected: {
      frame, ...golden.recording,
      timestamps: video.timestamps.map(({ label }) => label),
    },
    faults,
  })

  const { page } = fixtures
  const recording = player(page)
  for (const { label, seconds } of video.timestamps) {
    await page.getByRole("group", { name: "Idővonal" }).getByRole("button", { name: label, exact: true }).click()
    await expect(recording).toHaveJSProperty("currentTime", seconds)
    await expect(recording).toHaveJSProperty("seeking", false)
  }
  await page.getByRole("slider").press("Home")
  await expect(recording).toHaveJSProperty("currentTime", 0)
  await page.locator('[data-slot="media-player-play"]').click()
  expect(await rendered(page, () => recording.evaluate((node) =>
    node instanceof HTMLVideoElement && !node.paused && node.currentTime > 0
  ), sameValue(true))).toBe(true)
  await page.getByRole("button", { name: "Jelölés ide", exact: true }).click()
  await expect(recording).toHaveJSProperty("paused", true)
}
