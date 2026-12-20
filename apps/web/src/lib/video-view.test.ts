import { config } from "../config"
import { expect, it } from "vitest"
import type { Marker } from "@easter-review-desk-mcp/contract/domain/mark"
import {
  FALLBACK_FRAME_DURATION,
  formatTime,
  frameTolerance,
  framesAt,
  hasFrame,
  nearestTimeMarker,
  stepTime,
  timeMarkers,
  type TimedMarker,
  type VideoReview,
} from "./video-view"

const untimed: Marker = {
  id: "untimed",
  n: 1,
  author: "agent",
  x: 0,
  y: 0,
  w: 0,
  h: 0,
  note: "",
}
const later: TimedMarker = { ...untimed, id: "later", n: 2, time: 0.5 }
const start: TimedMarker = { ...untimed, id: "start", n: 3, time: 0 }

it("formats minutes and two-digit seconds, rounds down to tenths and clamps invalid times", () => {
  expect(formatTime(0)).toBe("0:00,0")
  expect(formatTime(2.5)).toBe("0:02,5")
  expect(formatTime(3)).toBe("0:03,0")
  expect(formatTime(2.59)).toBe("0:02,5")
  expect(formatTime(59.999)).toBe("0:59,9")
  expect(formatTime(65.19)).toBe("1:05,1")
  expect(formatTime(-1)).toBe("0:00,0")
  expect(formatTime(Number.NaN)).toBe("0:00,0")
  expect(formatTime(Number.POSITIVE_INFINITY)).toBe("0:00,0")
})

it("steps by the configured interval and clamps at zero, duration and invalid numbers", () => {
  const step = 1 / config.video.framesPerSecond
  expect(stepTime(1.01, 1, 8)).toBeCloseTo(1.01 + step, 4)
  expect(stepTime(1.01, -1, 8)).toBeCloseTo(1.01 - step, 4)
  expect(stepTime(0, 1, 8)).toBe(step)
  expect(stepTime(0, -1, 8)).toBe(0)
  expect(stepTime(Math.min(0.01, step / 2), -1, 8)).toBe(0)
  expect(stepTime(8, 1, 8)).toBe(8)
  expect(stepTime(8 - Math.min(0.01, step / 2), 1, 8)).toBe(8)
  expect(stepTime(0, 1, 0)).toBe(0)
  expect(stepTime(1, 1, Number.NaN)).toBe(0)
  expect(stepTime(Number.NaN, 1, 8)).toBeCloseTo(step, 4)
})

it("sorts timed markers without changing the original order", () => {
  const review: VideoReview = {
    kind: "video",
    id: "video",
    title: "",
    question: "",
    issueKey: "",
    sessionId: "",
    page: "",
    tags: [],
    status: "waiting-user",
    createdAt: "2026-01-01",
    rounds: [],
    options: [],
    markers: [later, untimed, start],
    comments: [],
    src: "",
  }

  expect(timeMarkers(review)).toEqual([start, later])
  expect(review.markers).toEqual([later, untimed, start])
})

it("picks one nearby marker and breaks ties by number", () => {
  const radius = config.video.nearestSeconds
  const next = { ...later, time: 2 * radius }
  expect(nearestTimeMarker([start, next], radius * 0.4)).toBe(start)
  expect(nearestTimeMarker([start, next], radius)).toBe(next)
  expect(nearestTimeMarker([next, start], radius)).toBe(next)
  expect(nearestTimeMarker([start, next], next.time + radius * 1.04)).toBeUndefined()
})

it("detects frames and shows a frame only at the moment its mark was made", () => {
  const framed: TimedMarker = { ...later, id: "framed", w: 0.2, h: 0.1 }
  expect(hasFrame(later)).toBe(false)
  expect(hasFrame(framed)).toBe(true)
  expect(hasFrame({ w: 0.2, h: 0 })).toBe(false)
  expect(hasFrame({ w: 0, h: 0.1 })).toBe(false)
  expect(framesAt([start, later, framed], 0.5)).toEqual([framed])
  const atZero = { ...framed, time: 0 }
  const overlay = config.video.overlaySeconds
  expect(framesAt([atZero], overlay * 0.6)).toEqual([atZero])
  expect(framesAt([atZero], overlay)).toEqual([])
  expect(framesAt([atZero], (4 * overlay) / 3)).toEqual([])
  expect(framesAt([later], 0.5)).toEqual([])
})

it("keeps a nonempty seek interval when the measured frame is as short as the tolerance", () => {
  const duration = config.video.frameEpsilonSeconds
  expect(frameTolerance(duration)).toBe(0)
  expect(frameTolerance(duration / 2)).toBe(0)
  expect(frameTolerance(duration * 2)).toBe(duration)
})

it("keeps the fixed playback estimate separate from button steps", () => {
  expect(FALLBACK_FRAME_DURATION).toBe(1 / 30)
})
