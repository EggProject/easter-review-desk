import { expect, it } from "@effect/vitest"
import { Effect, Schema } from "effect"
import { Marker, MarkPicture } from "@easter-review-desk/domain-schemas/mark"

const marker = { id: "m", n: 1, author: "user", x: 0, y: 1, w: 0, h: 1, note: "Note" }
const picture = { src: "image.png", width: 100, height: 100, x: 0, y: 1, w: 0, h: 1 }

it.effect("accepts each color and shape and rejects other values", () => Effect.sync(() => {
  for (const color of ["red", "blue", "green", "yellow", "purple"]) expect(Schema.decodeUnknownSync(Marker)({ ...marker, color }).color).toBe(color)
  for (const shape of ["rect", "ellipse"]) expect(Schema.decodeUnknownSync(Marker)({ ...marker, shape }).shape).toBe(shape)
  for (const field of ["color", "shape"]) expect(() => Schema.decodeUnknownSync(Marker)({ ...marker, [field]: "invalid" })).toThrow()
}))
it.effect("checks every geometry and picture fraction including finite boundaries", () => Effect.sync(() => {
  for (const field of ["x", "y", "w", "h"] as const) {
    for (const value of [0, 1]) {
      expect(Schema.decodeUnknownSync(Marker)({ ...marker, [field]: value })[field]).toBe(value)
      expect(Schema.decodeUnknownSync(MarkPicture)({ ...picture, [field]: value })[field]).toBe(value)
    }
    for (const value of [NaN, Infinity, -Infinity, -0.01, 1.01]) {
      expect(() => Schema.decodeUnknownSync(Marker)({ ...marker, [field]: value })).toThrow()
      expect(() => Schema.decodeUnknownSync(MarkPicture)({ ...picture, [field]: value })).toThrow()
    }
  }
}))
it.effect("preserves text, video and HTML marks", () => Effect.sync(() => {
  const marks = [
    { ...marker, passage: { side: "before", start: 2, end: 8, quote: "exact!" } },
    { ...marker, time: 4, x: 0, y: 0, w: 0, h: 0 },
    { ...marker, time: 4, shape: "ellipse" },
    { ...marker, anchor: { selector: "#content", text: "Text" }, picture, htmlPage: "state-b/index.html" },
  ]
  for (const mark of marks) expect(Schema.encodeSync(Marker)(Schema.decodeUnknownSync(Marker)(mark))).toStrictEqual(mark)
}))
