import type { Effect } from "effect"
import { Effect as EffectRuntime, Option } from "effect"
import { expect, it } from "@effect/vitest"
import {
  decodeCaptureReply,
  decodeCaptureRequest,
  decodePageMessage,
  decodePanelMessage,
} from "../../../lib/live/capture/messages.ts"

function parse<A>(decoder: (value: unknown) => Effect.Effect<A, unknown>, value: unknown): A | undefined {
  return Option.getOrUndefined(EffectRuntime.runSync(EffectRuntime.option(decoder(value))))
}

const mark = {
  id: "mark-1",
  kind: "element",
  selector: "#cart-count",
  text: "128",
  x: 0,
  y: 0,
  w: 1,
  h: 1,
}

it("accepts a mark at both ends of every fraction", () => {
  expect(parse(decodePageMessage, { live: "mark", mark })).toEqual({ live: "mark", mark })
  expect(parse(decodePageMessage, { live: "mark", mark: { ...mark, x: 1, y: 1, w: 1, h: 1 } })).toEqual({
    live: "mark",
    mark: { ...mark, x: 1, y: 1, w: 1, h: 1 },
  })
})

it("rejects a mark with a fraction, a kind or a length outside its limit", () => {
  expect(parse(decodePageMessage, { live: "mark", mark: { ...mark, x: 1.0001 } })).toBeUndefined()
  expect(parse(decodePageMessage, { live: "mark", mark: { ...mark, y: -0.1 } })).toBeUndefined()
  expect(parse(decodePageMessage, { live: "mark", mark: { ...mark, kind: "page" } })).toBeUndefined()
  expect(parse(decodePageMessage, { live: "mark", mark: { ...mark, selector: "a".repeat(4001) } })).toBeUndefined()
  expect(parse(decodePageMessage, { live: "mark", mark: { ...mark, text: "a".repeat(201) } })).toBeUndefined()
  expect(parse(decodePageMessage, { live: "mark", mark: { ...mark, id: "a".repeat(101) } })).toBeUndefined()
})

it("accepts the two selection modes and rejects a missing mark", () => {
  expect(parse(decodePageMessage, { live: "mark", mark: { ...mark, id: "a".repeat(100), kind: "area" } })).toEqual({
    live: "mark",
    mark: { ...mark, id: "a".repeat(100), kind: "area" },
  })
  expect(parse(decodePageMessage, { live: "mark" })).toBeUndefined()
  expect(parse(decodePageMessage, { live: "capture", mark })).toBeUndefined()
})

it("decodes the panel mode, accept and discard messages", () => {
  expect(parse(decodePanelMessage, { live: "mode", picking: true })).toEqual({ live: "mode", picking: true })
  expect(parse(decodePanelMessage, { live: "accepted", id: "m1" })).toEqual({ live: "accepted", id: "m1" })
  expect(parse(decodePanelMessage, { live: "discarded", id: "m1" })).toEqual({ live: "discarded", id: "m1" })
  expect(parse(decodePanelMessage, { live: "mode", picking: "yes" })).toBeUndefined()
  expect(parse(decodePanelMessage, { live: "accepted" })).toBeUndefined()
})

it("accepts only known mark colors", () => {
  const message = { live: "color", id: "m1", color: "yellow" }
  expect(parse(decodePanelMessage, message)).toEqual(message)
  expect(parse(decodePanelMessage, { ...message, color: "orange" })).toBeUndefined()
})

it("decodes a capture request with a non-negative tab id", () => {
  expect(parse(decodeCaptureRequest, { live: "capture", id: "c1", tabId: 0 })).toEqual({
    live: "capture",
    id: "c1",
    tabId: 0,
  })
  expect(parse(decodeCaptureRequest, { live: "capture", id: "c1", tabId: -1 })).toBeUndefined()
  expect(parse(decodeCaptureRequest, { live: "capture", id: "c1", tabId: 1.5 })).toBeUndefined()
  expect(parse(decodeCaptureRequest, { live: "capture", id: "c1" })).toBeUndefined()
})

it("accepts only a PNG capture reply and known refusal reasons", () => {
  const png = "data:image/png;base64,iVBORw0KGgo="
  expect(parse(decodeCaptureReply, { live: "captured", id: "c1", dataUrl: png })).toEqual({
    live: "captured",
    id: "c1",
    dataUrl: png,
  })
  expect(parse(decodeCaptureReply, { live: "captured", id: "c1", dataUrl: "data:image/jpeg;base64,abc" })).toBeUndefined()
  expect(parse(decodeCaptureReply, { live: "refused", id: "c1", reason: "restricted" })).toEqual({
    live: "refused",
    id: "c1",
    reason: "restricted",
  })
  expect(parse(decodeCaptureReply, { live: "refused", id: "c1", reason: "missing" })).toBeUndefined()
  expect(parse(decodeCaptureReply, { live: "failed", id: "c1", reason: "capture" })).toEqual({
    live: "failed",
    id: "c1",
    reason: "capture",
  })
})
