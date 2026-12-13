import { expect, it } from "vitest"
import type { Marker, VideoReview } from "./types"
import {
  formatTime,
  framesAt,
  nearestTimeMarker,
  stepTime,
  timeMarkers,
  type TimedMarker,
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

it("formats minutes and two-digit seconds and rounds down to tenths", () => {
  expect(formatTime(0)).toBe("0:00,0")
  expect(formatTime(2.59)).toBe("0:02,5")
  expect(formatTime(59.999)).toBe("0:59,9")
  expect(formatTime(65.19)).toBe("1:05,1")
})

it("steps by one frame at 30 fps and clamps at both ends", () => {
  expect(stepTime(1.01, 1, 8)).toBeCloseTo(1.01 + 1 / 30)
  expect(stepTime(1.01, -1, 8)).toBeCloseTo(1.01 - 1 / 30)
  expect(stepTime(0.01, -1, 8)).toBe(0)
  expect(stepTime(7.99, 1, 8)).toBe(8)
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
    duration: 8,
  }

  expect(timeMarkers(review)).toEqual([start, later])
  expect(review.markers).toEqual([later, untimed, start])
})

it("picks one nearby marker and breaks ties by number", () => {
  expect(nearestTimeMarker([start, later], 0.1)).toBe(start)
  expect(nearestTimeMarker([start, later], 0.25)).toBe(later)
  expect(nearestTimeMarker([later, start], 0.25)).toBe(later)
  expect(nearestTimeMarker([start, later], 0.76)).toBeUndefined()
})

it("shows a frame only at the moment its mark was made", () => {
  const framed: TimedMarker = { ...later, id: "framed", w: 0.2, h: 0.1 }
  expect(framesAt([start, later, framed], 0.5)).toEqual([framed])
  expect(framesAt([framed], 0.53)).toEqual([framed])
  expect(framesAt([framed], 0.56)).toEqual([])
  expect(framesAt([later], 0.5)).toEqual([])
})
