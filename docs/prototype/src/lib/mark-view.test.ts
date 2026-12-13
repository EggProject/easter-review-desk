import { expect, it } from "vitest"
import {
  hasFrame,
  markControls,
  markerShape,
  shortQuote,
  pictureMarks,
  markersOfFrame,
  markersOfOption,
  markersOfPane,
  passageSegments,
  sideText,
  trimmedPassage,
} from "./mark-view"
import { wordDiff } from "./review-logic"
import type { Marker, Review } from "./types"

const base = {
  id: "review",
  title: "",
  question: "",
  issueKey: "",
  sessionId: "",
  page: "",
  tags: [],
  status: "waiting-user",
  createdAt: "",
  rounds: [],
  options: [],
  markers: [],
  comments: [],
} satisfies Omit<Review, "kind">

function marker(n: number, target: Partial<Marker>): Marker {
  return {
    id: String(n),
    n,
    author: "agent",
    x: 0,
    y: 0,
    w: 1,
    h: 1,
    note: "",
    ...target,
  }
}

it("keeps picture marks in their original order", () => {
  const first = marker(5, {})
  const last = marker(1, {})
  expect(
    pictureMarks([
      first,
      marker(2, { anchor: { selector: "#title", text: "" } }),
      marker(3, { passage: { side: "before", start: 0, end: 1, quote: "a" } }),
      marker(4, { time: 0 }),
      last,
    ])
  ).toEqual([first, last])
})

it("returns only the frame's markers in ascending order", () => {
  const first = marker(1, { frameId: "frame" })
  const last = marker(4, { frameId: "frame" })
  const markers = [last, marker(2, { frameId: "other" }), marker(3, {}), first]
  expect(
    markersOfFrame({ ...base, kind: "batch", frames: [], markers }, "frame")
  ).toEqual([first, last])
  expect(markers[0]).toBe(last)
})

it("returns only the option's markers in ascending order", () => {
  const first = marker(1, { optionId: "option" })
  const last = marker(4, {
    optionId: "option",
    anchor: { selector: "#title", text: "" },
  })
  const markers = [last, marker(2, { optionId: "other" }), marker(3, {}), first]
  expect(
    markersOfOption({ ...base, kind: "variants", markers }, "option")
  ).toEqual([first, last])
})

it("returns the pane's anchored markers in ascending order", () => {
  const anchor = { selector: "#title", text: "" }
  const first = marker(1, { sideId: "a", anchor })
  const last = marker(5, { sideId: "a", anchor })
  const markers = [
    last,
    marker(2, { sideId: "a" }),
    marker(3, { sideId: "b", anchor }),
    marker(4, { anchor }),
    first,
  ]
  expect(
    markersOfPane({ ...base, kind: "html", panes: [], markers }, "a")
  ).toEqual([first, last])
})

const parts = wordDiff("first old ending", "first new ending")
const segment = (
  text: string,
  type: "same" | "removed" | "added" | "space",
  start: number,
  markIds: string[] = []
) => ({ text, type, start, markIds })

it("joins only the requested side's parts with single spaces", () => {
  expect(sideText(parts, "before")).toBe("first old ending")
  expect(sideText(parts, "after")).toBe("first new ending")
  expect(sideText([], "after")).toBe("")
})

it("keeps the diff parts and intervening spaces when there is no passage", () => {
  expect(passageSegments(parts, "before", [])).toEqual([
    segment("first", "same", 0),
    segment(" ", "space", 5),
    segment("old", "removed", 6),
    segment(" ", "space", 9),
    segment("ending", "same", 10),
  ])
  expect(passageSegments([], "after", [])).toEqual([])
})

it("splits a part at both ends of an internal passage", () => {
  expect(
    passageSegments(parts, "after", [{ id: "middle", start: 7, end: 8 }])
  ).toEqual([
    segment("first", "same", 0),
    segment(" ", "space", 5),
    segment("n", "added", 6),
    segment("e", "added", 7, ["middle"]),
    segment("w", "added", 8),
    segment(" ", "space", 9),
    segment("ending", "same", 10),
  ])
})

it("marks both parts and their intervening space when a passage crosses them", () => {
  const segments = passageSegments(parts, "after", [
    { id: "across", start: 3, end: 8 },
  ])
  expect(segments).toEqual([
    segment("fir", "same", 0),
    segment("st", "same", 3, ["across"]),
    segment(" ", "space", 5, ["across"]),
    segment("ne", "added", 6, ["across"]),
    segment("w", "added", 8),
    segment(" ", "space", 9),
    segment("ending", "same", 10),
  ])
  expect(segments.map(({ text }) => text).join("")).toBe(
    sideText(parts, "after")
  )
})

it("lists overlapping passage IDs in the supplied order", () => {
  expect(
    passageSegments(parts, "after", [
      { id: "later", start: 2, end: 5 },
      { id: "earlier", start: 1, end: 4 },
    ]).slice(0, 4)
  ).toEqual([
    segment("f", "same", 0),
    segment("i", "same", 1, ["earlier"]),
    segment("rs", "same", 2, ["later", "earlier"]),
    segment("t", "same", 4, ["later"]),
  ])
})

it("marks a passage through the final character without an empty segment", () => {
  expect(
    passageSegments(parts, "after", [{ id: "end", start: 12, end: 16 }]).slice(
      4
    )
  ).toEqual([segment("en", "same", 10), segment("ding", "same", 12, ["end"])])
})

it("swaps reversed passage offsets", () => {
  expect(trimmedPassage("abcdef", "before", 5, 2)).toEqual({
    side: "before",
    start: 2,
    end: 5,
    quote: "cde",
  })
})

it("clamps both passage offsets to the text bounds", () => {
  expect(trimmedPassage("abc", "after", -4, 8)).toEqual({
    side: "after",
    start: 0,
    end: 3,
    quote: "abc",
  })
})

it("trims whitespace at both ends and preserves internal whitespace", () => {
  expect(trimmedPassage("X \talpha beta\n Y", "after", 1, 15)).toEqual({
    side: "after",
    start: 3,
    end: 13,
    quote: "alpha beta",
  })
})

it("returns null for whitespace-only and empty selections", () => {
  expect(trimmedPassage(" \t ", "before", 0, 3)).toBeNull()
  expect(trimmedPassage("abc", "before", 2, 2)).toBeNull()
  expect(trimmedPassage("abc", "before", 5, 8)).toBeNull()
})

it("shortens only quotes longer than sixty characters", () => {
  expect(shortQuote("a".repeat(60))).toBe("a".repeat(60))
  expect(shortQuote("a".repeat(61))).toBe(`${"a".repeat(60)}…`)
})

const free = { showable: true, markable: true, visible: true, drawing: false }

it("lets a markable view draw and hide marks", () => {
  expect(markControls(free)).toEqual({ canDraw: true, canToggleVisible: true })
})

it("turns drawing off while the marks are hidden", () => {
  expect(markControls({ ...free, visible: false })).toEqual({
    canDraw: false,
    canToggleVisible: true,
  })
})

it("keeps the marks shown while one is drawn", () => {
  expect(markControls({ ...free, drawing: true })).toEqual({
    canDraw: true,
    canToggleVisible: false,
  })
})

it("turns both mark controls off in a view that shows no marks", () => {
  expect(markControls({ ...free, showable: false })).toEqual({
    canDraw: false,
    canToggleVisible: false,
  })
})

it("turns drawing off when the person may not add a mark", () => {
  expect(markControls({ ...free, markable: false })).toEqual({
    canDraw: false,
    canToggleVisible: true,
  })
})

it("draws a mark without a shape as a rectangle", () => {
  expect(markerShape({})).toBe("rect")
  expect(markerShape({ shape: "ellipse" })).toBe("ellipse")
})

it("tells a mark with a frame from one that stands for a moment only", () => {
  expect(hasFrame({ w: 0.2, h: 0.1 })).toBe(true)
  expect(hasFrame({ w: 0, h: 0 })).toBe(false)
  expect(hasFrame({ w: 0.2, h: 0 })).toBe(false)
})
