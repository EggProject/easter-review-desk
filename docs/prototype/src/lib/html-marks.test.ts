import { describe, expect, it } from "vitest"
import {
  deskMarks,
  draftPicture,
  frameMessagesToPost,
  offeredWidth,
  pictureRect,
  parseFrameMessage as parse,
  frameToken,
  sameWidth,
} from "./html-marks"
import type { Marker } from "./types"

const token = "0123456789abcdef0123456789abcdef"
function parseFrameMessage(data: unknown) {
  return parse(
    typeof data === "object" && data !== null ? { ...data, token } : data,
    token
  )
}

const rect = { x: 0.1, y: 0.25, w: 0.5, h: 0.75 }
const anchor = { selector: "#summary", text: "Summary" }
const ready = { desk: "ready" }
const status = { desk: "status", width: 1280, found: ["mark-1"] }
const draft = { desk: "draft", anchor, width: 1280, view: rect, ...rect }
const draftCancel = { desk: "draft-cancel" }
describe("frameMessagesToPost", () => {
  const marks = JSON.stringify({
    desk: "marks",
    marks: [],
    draft: null,
    visible: true,
  })
  const last = { marks, picking: false }

  it("posts both messages when neither has been posted", () => {
    expect(frameMessagesToPost({}, marks, false, false, false)).toEqual({
      marks: true,
      mode: true,
    })
  })

  it("posts nothing when both messages match the last posted values", () => {
    expect(frameMessagesToPost(last, marks, false, false, false)).toEqual({
      marks: false,
      mode: false,
    })
  })

  it("posts only marks when the marks message changes", () => {
    const hidden = JSON.stringify({
      desk: "marks",
      marks: [],
      draft: null,
      visible: false,
    })
    expect(frameMessagesToPost(last, hidden, false, false, false)).toEqual({
      marks: true,
      mode: false,
    })
  })

  it("posts only mode when picking changes", () => {
    expect(frameMessagesToPost(last, marks, true, false, false)).toEqual({
      marks: false,
      mode: true,
    })
  })

  it("posts both messages when forced", () => {
    expect(frameMessagesToPost(last, marks, false, true, false)).toEqual({
      marks: true,
      mode: true,
    })
  })

  it("holds changed marks while capture is pending", () => {
    expect(frameMessagesToPost(last, "changed", false, false, true).marks).toBe(
      false
    )
  })

  it("posts marks when forced during capture", () => {
    expect(frameMessagesToPost(last, marks, false, true, true).marks).toBe(true)
  })

  it("keeps mode changes independent of the hold", () => {
    expect(frameMessagesToPost(last, marks, true, false, true).mode).toBe(true)
    expect(frameMessagesToPost(last, marks, false, false, true).mode).toBe(
      false
    )
  })
})

it("treats page widths within one pixel as the same", () => {
  expect(sameWidth(389, 390)).toBe(true)
  expect(sameWidth(388, 390)).toBe(false)
})

it("finds the first offered width within one pixel", () => {
  expect(offeredWidth(389, [390, 768, 1280])).toBe(390)
  expect(offeredWidth(389, [390, 389])).toBe(390)
  expect(offeredWidth(500, [390, 768, 1280])).toBeUndefined()
})

it("accepts a ready message", () => {
  expect(parseFrameMessage(ready)).toEqual(ready)
})

it("accepts a status message and copies the list of found IDs", () => {
  const result = parseFrameMessage(status)
  expect(result).toEqual(status)
  expect(result?.desk === "status" && result.found).not.toBe(status.found)
})

it("accepts a draft message", () => {
  expect(parseFrameMessage(draft)).toEqual(draft)
})

it("rejects a draft without a view", () => {
  expect(
    parseFrameMessage({ desk: "draft", anchor, width: draft.width, ...rect })
  ).toBeUndefined()
})

it("rejects a draft with an array as its view", () => {
  const view = Object.assign([], rect)
  expect(parseFrameMessage({ ...draft, view })).toBeUndefined()
})

it("clamps finite draft view fractions outside zero through one", () => {
  expect(
    parseFrameMessage({ ...draft, view: { ...rect, x: -0.5, w: 1.5 } })
  ).toEqual({ ...draft, view: { ...rect, x: 0, w: 1 } })
})

it("strips an extra field from the draft view", () => {
  expect(
    parseFrameMessage({ ...draft, view: { ...rect, extra: true } })
  ).toStrictEqual(draft)
})

it("accepts a draft-cancel message", () => {
  expect(parseFrameMessage(draftCancel)).toEqual(draftCancel)
})

it("refuses values without a recognized message shape", () => {
  for (const value of [
    undefined,
    null,
    [],
    "ready",
    1,
    {},
    { desk: "other" },
  ]) {
    expect(parseFrameMessage(value)).toBeUndefined()
  }
})

it("builds a fresh message with only known fields at each level", () => {
  const payload = {
    ...draft,
    extra: true,
    anchor: { ...anchor, extra: true },
  }
  const parsed = parseFrameMessage(payload)
  expect(parsed).toStrictEqual(draft)
  expect(parsed).not.toBe(payload)
  expect(parsed?.desk === "draft" && parsed.anchor).not.toBe(payload.anchor)

  for (const message of [ready, status, draftCancel]) {
    expect(parseFrameMessage({ ...message, extra: true })).toStrictEqual(
      message
    )
  }
})

it("refuses missing, non-numeric and non-finite numeric fields", () => {
  const cases = [
    { message: status, fields: ["width"] },
    { message: draft, fields: ["width", "x", "y", "w", "h"] },
  ]
  for (const { message, fields } of cases) {
    for (const field of fields) {
      for (const invalid of [undefined, "1", NaN, Infinity, -Infinity]) {
        expect(
          parseFrameMessage({ ...message, [field]: invalid }),
          field
        ).toBeUndefined()
      }
    }
  }
})

it("clamps each rectangle field independently to zero through one", () => {
  for (const message of [draft]) {
    expect(
      parseFrameMessage({ ...message, x: -0.5, y: 1.5, w: 2, h: -1 })
    ).toEqual({
      ...message,
      x: 0,
      y: 1,
      w: 1,
      h: 0,
    })
  }
})

it("requires integer page widths from one through ten thousand", () => {
  for (const message of [status, draft]) {
    for (const width of [0, 10001, 1280.5]) {
      expect(parseFrameMessage({ ...message, width })).toBeUndefined()
    }
    for (const width of [1, 10000]) {
      expect(parseFrameMessage({ ...message, width })).toEqual({
        ...message,
        width,
      })
    }
  }
})

it("requires a draft anchor object", () => {
  for (const invalid of [undefined, null, [], {}]) {
    expect(parseFrameMessage({ ...draft, anchor: invalid })).toBeUndefined()
  }
})

it("requires a selector string from one through four thousand characters", () => {
  for (const selector of [undefined, 1, "", "s".repeat(4001)]) {
    expect(
      parseFrameMessage({ ...draft, anchor: { ...anchor, selector } })
    ).toBeUndefined()
  }
  for (const selector of ["s", "s".repeat(4000)]) {
    const valid = { ...draft, anchor: { ...anchor, selector } }
    expect(parseFrameMessage(valid)).toEqual(valid)
  }
})

it("requires anchor text to be a string", () => {
  expect(
    parseFrameMessage({ ...draft, anchor: { ...anchor, text: 1 } })
  ).toBeUndefined()
  const empty = { ...draft, anchor: { ...anchor, text: "" } }
  expect(parseFrameMessage(empty)).toEqual(empty)
})

it("cuts anchor text to two hundred characters", () => {
  const text = "a".repeat(200)
  expect(
    parseFrameMessage({ ...draft, anchor: { ...anchor, text: text + "b" } })
  ).toEqual({
    ...draft,
    anchor: { ...anchor, text },
  })
})

it("requires an array of found IDs", () => {
  expect(parseFrameMessage({ ...status, found: "mark-1" })).toBeUndefined()
  expect(parseFrameMessage({ ...status, found: [] })).toEqual({
    ...status,
    found: [],
  })
})

it("limits found IDs to two hundred entries", () => {
  const found = Array<string>(200).fill("mark")
  expect(parseFrameMessage({ ...status, found })).toEqual({ ...status, found })
  expect(
    parseFrameMessage({ ...status, found: [...found, "extra"] })
  ).toBeUndefined()
})

it("requires each found ID to be a string of at most one hundred characters", () => {
  const found = ["", "a".repeat(100)]
  expect(parseFrameMessage({ ...status, found })).toEqual({ ...status, found })
  for (const invalid of [[1], Array(1), ["a".repeat(101)]]) {
    expect(parseFrameMessage({ ...status, found: invalid })).toBeUndefined()
  }
})

it("projects anchored marks in ascending order and flags the selected mark", () => {
  const first: Marker = {
    id: "first",
    n: 1,
    author: "agent",
    note: "Note",
    anchor,
    ...rect,
  }
  const last = {
    ...first,
    id: "last",
    n: 3,
    color: "purple" as const,
    anchor: { ...anchor, selector: "#checkout" },
  }
  const markers = [
    last,
    { ...first, id: "unanchored", n: 2, anchor: undefined },
    first,
  ]
  expect(deskMarks(markers, "last")).toStrictEqual([
    {
      id: "first",
      n: 1,
      selector: "#summary",
      selected: false,
      color: "blue",
      ...rect,
    },
    {
      id: "last",
      n: 3,
      selector: "#checkout",
      selected: true,
      color: "purple",
      ...rect,
    },
  ])
  expect(deskMarks(markers, undefined).some(({ selected }) => selected)).toBe(
    false
  )
  expect(markers[0]).toBe(last)
})

it("requires the token on each message type", () => {
  for (const message of [ready, status, draft, draftCancel]) {
    expect(parse({ ...message, token }, token)).toEqual(message)
    expect(parse(message, token)).toBeUndefined()
    expect(parse({ ...message, token: "other" }, token)).toBeUndefined()
  }
})

it("formats bytes as lowercase hexadecimal", () => {
  expect(frameToken(new Uint8Array([0, 1, 15, 16, 255]))).toBe("00010f10ff")
})

it("builds a draft picture from the capture and view", () => {
  const view = { x: 0.375, y: 0.25, w: 0.5, h: 0.375 }
  const result = {
    src: "picture",
    width: 800,
    height: 400,
    cut: { x: 0.25, y: 0.125, w: 0.625, h: 0.75 },
  }
  expect(draftPicture(view, result)).toEqual({
    src: "picture",
    width: 800,
    height: 400,
    x: 0.2,
    y: 1 / 6,
    w: 0.8,
    h: 0.5,
  })
})

it("converts the visible mark into cut picture fractions", () => {
  const cut = { x: 0.25, y: 0.25, w: 0.5, h: 0.5 }
  expect(pictureRect({ x: 0.5, y: 0.5, w: 0.5, h: 0.5 }, cut)).toEqual({
    x: 0.5,
    y: 0.5,
    w: 0.5,
    h: 0.5,
  })
  expect(pictureRect({ x: 0, y: 0, w: 0.1, h: 0.1 }, cut)).toEqual({
    x: 0,
    y: 0,
    w: 0,
    h: 0,
  })
})

it("clips a mark crossing only the right edge of the cut", () => {
  const cut = { x: 0.25, y: 0.25, w: 0.5, h: 0.5 }
  const view = { x: 0.625, y: 0.375, w: 0.25, h: 0.25 }
  expect(pictureRect(view, cut)).toEqual({ x: 0.75, y: 0.25, w: 0.25, h: 0.5 })
})

it("clips a mark crossing only the bottom edge of the cut", () => {
  const cut = { x: 0.25, y: 0.25, w: 0.5, h: 0.5 }
  const view = { x: 0.375, y: 0.625, w: 0.25, h: 0.25 }
  expect(pictureRect(view, cut)).toEqual({ x: 0.25, y: 0.75, w: 0.5, h: 0.25 })
})

it("fills the picture when the mark view contains the cut", () => {
  const cut = { x: 0.25, y: 0.25, w: 0.5, h: 0.5 }
  const view = { x: 0.125, y: 0.125, w: 0.75, h: 0.75 }
  expect(pictureRect(view, cut)).toEqual({ x: 0, y: 0, w: 1, h: 1 })
})
