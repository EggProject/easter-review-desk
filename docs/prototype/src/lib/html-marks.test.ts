import { describe, expect, it } from "vitest"
import {
  deskMarks,
  frameMessagesToPost,
  offeredWidth,
  parseFrameMessage as parse,
  frameToken,
  sameWidth,
  updatePictureRequest,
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
const draft = { desk: "draft", anchor, width: 1280, ...rect }
const draftCancel = { desk: "draft-cancel" }
const picture = {
  desk: "picture",
  request: 2,
  src: "data:image/png;base64,AAAA",
  width: 1280,
  height: 720,
  ...rect,
} as const
const pictureFailed = { desk: "picture-failed", request: 2 } as const

describe("frameMessagesToPost", () => {
  const marks = JSON.stringify({
    desk: "marks",
    marks: [],
    draft: null,
    visible: true,
  })
  const last = { marks, picking: false }

  it("posts both messages when neither has been posted", () => {
    expect(frameMessagesToPost({}, marks, false, false)).toEqual({
      marks: true,
      mode: true,
    })
  })

  it("posts nothing when both messages match the last posted values", () => {
    expect(frameMessagesToPost(last, marks, false, false)).toEqual({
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
    expect(frameMessagesToPost(last, hidden, false, false)).toEqual({
      marks: true,
      mode: false,
    })
  })

  it("posts only mode when picking changes", () => {
    expect(frameMessagesToPost(last, marks, true, false)).toEqual({
      marks: false,
      mode: true,
    })
  })

  it("posts both messages when forced", () => {
    expect(frameMessagesToPost(last, marks, false, true)).toEqual({
      marks: true,
      mode: true,
    })
  })
})

it("resolves the waiting request with null when a new one starts", () => {
  const first = { request: 1 }
  const second = { request: 2 }
  const started = updatePictureRequest(null, { desk: "start", pending: first })
  expect(started).toEqual({ pending: first, resolution: null })
  expect(
    updatePictureRequest(started.pending, { desk: "start", pending: second })
  ).toEqual({ pending: second, resolution: { pending: first, value: null } })
})

it("resolves a matching answer with the picture and clears the request", () => {
  const pending = { request: 2 }
  expect(updatePictureRequest(pending, picture)).toEqual({
    pending: null,
    resolution: {
      pending,
      value: {
        src: picture.src,
        width: picture.width,
        height: picture.height,
        ...rect,
      },
    },
  })
})

it("ignores an answer with another request number", () => {
  const pending = { request: 1 }
  const next = updatePictureRequest(pending, picture)
  expect(next.pending).toBe(pending)
  expect(next.resolution).toBeNull()
})

it("resolves a matching picture failure with null", () => {
  const pending = { request: 2 }
  expect(updatePictureRequest(pending, pictureFailed)).toEqual({
    pending: null,
    resolution: { pending, value: null },
  })
})

it("ignores an old timeout and resolves the current timeout with null", () => {
  const pending = { request: 2 }
  const next = updatePictureRequest(pending, { desk: "timeout", request: 1 })
  expect(next.pending).toBe(pending)
  expect(next.resolution).toBeNull()
  expect(
    updatePictureRequest(next.pending, { desk: "timeout", request: 2 })
  ).toEqual({ pending: null, resolution: { pending, value: null } })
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

it("accepts a draft-cancel message", () => {
  expect(parseFrameMessage(draftCancel)).toEqual(draftCancel)
})

it("accepts a picture message", () => {
  expect(parseFrameMessage(picture)).toEqual(picture)
})

it("accepts a picture-failed message", () => {
  expect(parseFrameMessage(pictureFailed)).toEqual(pictureFailed)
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

  for (const message of [ready, status, draftCancel, picture, pictureFailed]) {
    expect(parseFrameMessage({ ...message, extra: true })).toStrictEqual(
      message
    )
  }
})

it("refuses missing, non-numeric and non-finite numeric fields", () => {
  const cases = [
    { message: status, fields: ["width"] },
    { message: draft, fields: ["width", "x", "y", "w", "h"] },
    {
      message: picture,
      fields: ["width", "height", "request", "x", "y", "w", "h"],
    },
    { message: pictureFailed, fields: ["request"] },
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
  for (const message of [draft, picture]) {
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

it("requires an integer request in both picture responses", () => {
  for (const message of [picture, pictureFailed]) {
    expect(parseFrameMessage({ ...message, request: 1.5 })).toBeUndefined()
    expect(parseFrameMessage({ ...message, request: -1 })).toEqual({
      ...message,
      request: -1,
    })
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

it("requires a picture source string with the PNG data URL prefix", () => {
  for (const src of [undefined, 1, "", "data:image/jpeg;base64,AAAA"]) {
    expect(parseFrameMessage({ ...picture, src })).toBeUndefined()
  }
})

it("limits the picture source to six million characters", () => {
  const src = picture.src.padEnd(6000000, "A")
  expect(parseFrameMessage({ ...picture, src })?.desk).toBe("picture")
  expect(parseFrameMessage({ ...picture, src: src + "A" })).toBeUndefined()
})

it("requires integer picture dimensions from one through twenty thousand", () => {
  for (const field of ["width", "height"]) {
    for (const value of [0, 20001, 1.5]) {
      expect(parseFrameMessage({ ...picture, [field]: value })).toBeUndefined()
    }
    for (const value of [1, 20000]) {
      const valid = { ...picture, [field]: value }
      expect(parseFrameMessage(valid)).toEqual(valid)
    }
  }
})

it("accepts a picture at all three limits at once", () => {
  const maximum = {
    ...picture,
    width: 20000,
    height: 20000,
    src: picture.src.padEnd(6000000, "A"),
  }
  expect(parseFrameMessage(maximum)).toEqual(maximum)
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
    anchor: { ...anchor, selector: "#checkout" },
  }
  const markers = [
    last,
    { ...first, id: "unanchored", n: 2, anchor: undefined },
    first,
  ]
  expect(deskMarks(markers, "last")).toStrictEqual([
    { id: "first", n: 1, selector: "#summary", selected: false, ...rect },
    { id: "last", n: 3, selector: "#checkout", selected: true, ...rect },
  ])
  expect(deskMarks(markers, undefined).some(({ selected }) => selected)).toBe(
    false
  )
  expect(markers[0]).toBe(last)
})

it("requires the token on each message type", () => {
  for (const message of [
    ready,
    status,
    draft,
    draftCancel,
    picture,
    pictureFailed,
  ]) {
    expect(parse({ ...message, token }, token)).toEqual(message)
    expect(parse(message, token)).toBeUndefined()
    expect(parse({ ...message, token: "other" }, token)).toBeUndefined()
  }
})

it("formats bytes as lowercase hexadecimal", () => {
  expect(frameToken(new Uint8Array([0, 1, 15, 16, 255]))).toBe("00010f10ff")
})
