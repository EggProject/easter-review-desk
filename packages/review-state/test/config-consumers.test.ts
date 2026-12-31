import { testTranslations } from "@easter-review-desk/i18n/testing"
import { expect, it, vi } from "vitest"
import { reviewThumbs } from "@easter-review-desk/review-state/lib/review-view"
import { FALLBACK_FRAME_DURATION, formatTime, stepTime } from "@easter-review-desk/review-state/lib/video-view"
import { waitingLabel } from "@easter-review-desk/review-state/lib/review-logic"
import { markerColor } from "@easter-review-desk/review-state/lib/mark-colors"
import { frameUncoverShift, rectFromDrag } from "@easter-review-desk/review-state/lib/image-view"
import { markButtonPlace } from "@easter-review-desk/review-state/lib/text-view-passage"
import { noteEscapeCancels } from "@easter-review-desk/review-state/components/review/marks/note-escape"
import { parseFrameMessage } from "@easter-review-desk/review-state/lib/html-marks-messages"

vi.mock("../config.json", async (original) => {
  const { default: settings } = await original<{ default: typeof import("../config.json") }>()
  return { default: {
    ...settings,
    splash: { ...settings.splash, bounceCount: 1 },
    clock: { framePosition: 0.4, previous: ".", next: ",", fractionDigits: 2, secondDigits: 1 },
    messages: { minWidthPx: 320, maxWidthPx: 640, maxIds: 1 },
    htmlWidth: 320,
    batchWidth: 640,
    video: { framesPerSecond: 120, frameEpsilonSeconds: 1e-6, nearestSeconds: 0.125, overlaySeconds: 0.02 },
    theme: "dark",
    reviewTab: "comments",
    thumbnails: { list: 1, preview: 3, perSide: 2, minimum: 1 },
    image: { layout: "fade", zoom: 125, zooms: ["fit", 125], opacityPct: 0 },
    marks: { minDrag: 0.25, textMarginPx: 0, imageGapPx: 0, color: "purple" },
    time: { msPerMinute: 1000, showMinutesFrom: 2, minutesPerHour: 5, minutesPerDay: 20 },
    keys: { accept: "y", edit: "n", palette: "p", cancel: "F2", notifications: "F8" },
  } }
})

it("applies an alternate JSON module to the actual consumers", async () => {
  const t = (await testTranslations("hu")).getFixedT(null, "web")
  const shot = (width: number) => ({
    id: String(width), width, measuredWidth: width, height: 10, capturedAt: "", src: "", commit: "",
  })
  const review = {
    id: "", title: "", question: "", issueKey: "", sessionId: "", page: "", tags: [],
    status: "waiting-user", createdAt: "", options: [], markers: [], comments: [], rounds: [],
  } as const
  const pair = {
    ...review, kind: "before-after",
    sides: [
      { id: "b", label: "", shots: [shot(480)] },
      { id: "a", label: "", shots: [shot(320), shot(640), shot(960)] },
    ],
  } as const
  expect(reviewThumbs(pair, 3).map((item) => item.width)).toEqual([960, 640, 480])
  expect(reviewThumbs(pair, -1).map((item) => item.width)).toEqual([960])
  const label = (seconds: number) => waitingLabel(new Date(0).toISOString(), new Date(seconds * 1000).toISOString(), t)
  expect([1, 2, 5, 6, 20].map(label)).toEqual(["most", "2 perce", "1 órája", "1 óra 1 perce", "1 napja"])
  expect(markerColor({})).toBe("purple")
  expect(markerColor({ color: "red" })).toBe("red")
  expect(frameUncoverShift({ formBottom: 8, frameTop: 6 })).toBe(2)
  expect(rectFromDrag({ x: 0, y: 0 }, { x: 0.24, y: 1 })).toBeNull()
  expect(rectFromDrag({ x: 0, y: 0 }, { x: 0.25, y: 1 })).toMatchObject({ w: 0.25 })
  expect(markButtonPlace({ left: 0, width: 4, top: 0 }, { left: 0, top: 0, width: 400 }).left).toBe(2)
  expect(noteEscapeCancels("Escape", false)).toBe(false)
  expect(noteEscapeCancels("F2", true)).toBe(false)
  expect(noteEscapeCancels("F2", false)).toBe(true)
  const status = (width: number, found = ["a"]) =>
    parseFrameMessage({ token: "t", desk: "status", width, found }, "t")
  expect(status(319)).toBeUndefined()
  expect(status(320)).toMatchObject({ found: ["a"] })
  expect(status(640)).toMatchObject({ width: 640 })
  expect(status(641)).toBeUndefined()
  expect(status(320, ["a", "b"])).toBeUndefined()
})

it("changes the button step independently of unmeasured playback", () => {
  expect(stepTime(0, 1, 8)).toBe(1 / 120)
  expect(FALLBACK_FRAME_DURATION).toBe(1 / 30)
})

it("formats the configured precision across a minute boundary", async () => {
  const translations = await testTranslations("hu")
  const t = translations.getFixedT(null, "web")
  expect(formatTime(59.999, t)).toBe("0:59,99")
  expect(formatTime(60.05, t)).toBe("1:0,05")
  await translations.changeLanguage("en")
  expect(formatTime(59.999, t)).toBe("0:59.99")
  expect(formatTime(60.05, t)).toBe("1:0.05")
})
