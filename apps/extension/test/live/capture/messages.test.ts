import { Option } from "effect"
import { expect, it } from "@effect/vitest"
import {
  decodeCaptureReply,
  decodeCaptureRequest,
  decodePageMessage,
} from "@easter-review-desk/page-capture/messages"
import { decodePanelMessage } from "@easter-review-desk/page-capture/panel-message"

const mark = {
  fractions: { x: 0, y: 0, w: 1, h: 1 },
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
  expect(Option.getOrUndefined(decodePageMessage({ live: "mark", mark }))).toEqual({ live: "mark", mark })
  expect(Option.getOrUndefined(decodePageMessage({ live: "mark", mark: { ...mark, x: 1, y: 1, w: 1, h: 1 } }))).toEqual({
    live: "mark",
    mark: { ...mark, x: 1, y: 1, w: 1, h: 1 },
  })
})

it("rejects a mark with a fraction, a kind or a length outside its limit", () => {
  expect(Option.getOrUndefined(decodePageMessage({ live: "mark", mark: { ...mark, x: 1.0001 } }))).toBeUndefined()
  expect(Option.getOrUndefined(decodePageMessage({ live: "mark", mark: { ...mark, y: -0.1 } }))).toBeUndefined()
  expect(Option.getOrUndefined(decodePageMessage({ live: "mark", mark: { ...mark, kind: "page" } }))).toBeUndefined()
  expect(Option.getOrUndefined(decodePageMessage({ live: "mark", mark: { ...mark, selector: "a".repeat(4001) } }))).toBeUndefined()
  expect(Option.getOrUndefined(decodePageMessage({ live: "mark", mark: { ...mark, text: "a".repeat(201) } }))).toBeUndefined()
  expect(Option.getOrUndefined(decodePageMessage({ live: "mark", mark: { ...mark, id: "a".repeat(101) } }))).toBeUndefined()
})

it("accepts the two selection modes and rejects a missing mark", () => {
  expect(Option.getOrUndefined(decodePageMessage({ live: "mark", mark: { ...mark, id: "a".repeat(100), kind: "area" } }))).toEqual({
    live: "mark",
    mark: { ...mark, id: "a".repeat(100), kind: "area" },
  })
  expect(Option.getOrUndefined(decodePageMessage({ live: "mark" }))).toBeUndefined()
  expect(Option.getOrUndefined(decodePageMessage({ live: "capture", mark }))).toBeUndefined()
})

it("validates the element-relative rectangle in both directions and keeps restore commands separate", () => {
  const ready = { live: "ready" }
  expect(Option.getOrUndefined(decodePageMessage(ready))).toEqual(ready)
  expect(decodePanelMessage(ready)).toBeUndefined()
  const restored = { id: mark.id, selector: mark.selector, fractions: mark.fractions, color: "red" }
  const restore = { live: "restore", marks: [restored] }
  expect(decodePanelMessage(restore)).toEqual(restore)
  expect(Option.getOrUndefined(decodePageMessage(restore))).toBeUndefined()
  for (const fractions of [null, undefined, "1", {}, { ...mark.fractions, w: -1 }, { ...mark.fractions, y: 1.01 }]) {
    expect(Option.getOrUndefined(decodePageMessage({ live: "mark", mark: { ...mark, fractions } }))).toBeUndefined()
    expect(decodePanelMessage({ ...restore, marks: [{ ...restored, fractions }] })).toBeUndefined()
  }
  for (const marks of [undefined, {}, [null], [{ ...restored, id: "a".repeat(101) }],
    [{ ...restored, selector: "a".repeat(4001) }], [{ ...restored, color: "orange" }]]) {
    expect(decodePanelMessage({ ...restore, marks })).toBeUndefined()
  }
})

it("keeps cancellation, removal and clearing in their own message direction", () => {
  const cancelled = { live: "cancelled" }
  expect(Option.getOrUndefined(decodePageMessage(cancelled))).toEqual(cancelled)
  expect(decodePanelMessage(cancelled)).toBeUndefined()
  for (const command of [{ live: "remove", id: "m1" }, { live: "clear" }]) {
    expect(decodePanelMessage(command)).toEqual(command)
    expect(Option.getOrUndefined(decodePageMessage(command))).toBeUndefined()
  }
})

it("decodes the panel mode, accept and discard messages", () => {
  expect(decodePanelMessage({ live: "mode", picking: true })).toEqual({ live: "mode", picking: true })
  expect(decodePanelMessage({ live: "accepted", id: "m1" })).toEqual({ live: "accepted", id: "m1" })
  expect(decodePanelMessage({ live: "discarded", id: "m1" })).toEqual({ live: "discarded", id: "m1" })
  expect(decodePanelMessage({ live: "mode", picking: "yes" })).toBeUndefined()
  expect(decodePanelMessage({ live: "accepted" })).toBeUndefined()
})

it("accepts only known mark colors", () => {
  const message = { live: "color", id: "m1", color: "yellow" }
  expect(decodePanelMessage(message)).toEqual(message)
  expect(decodePanelMessage({ ...message, color: "orange" })).toBeUndefined()
})

it("checks each panel id in UTF-16 code units and strips unrelated fields", () => {
  for (const command of [{ live: "accepted" }, { live: "discarded" }, { live: "remove" }, { live: "color", color: "red" }]) {
    const message = { ...command, id: "😀".repeat(50) }
    expect(decodePanelMessage({ ...message, extra: true })).toEqual(message)
    expect(decodePanelMessage({ ...message, id: message.id + "a" })).toBeUndefined()
    expect(decodePanelMessage({ ...message, id: false })).toBeUndefined()
    expect(decodePanelMessage(command)).toBeUndefined()
  }
})

it("rejects malformed panel messages and every non-palette color", () => {
  for (const value of [null, undefined, true, 1, "mode", [], {}, { live: "mode" }, { live: "unknown" }]) {
    expect(decodePanelMessage(value)).toBeUndefined()
  }
  for (const color of [null, undefined, false, 1, ["blue"], {}, "constructor", "__proto__"]) {
    expect(decodePanelMessage({ live: "color", id: "m1", color })).toBeUndefined()
  }
})

it("decodes a capture request with a non-negative tab id", () => {
  expect(Option.getOrUndefined(decodeCaptureRequest({ live: "capture", id: "c1", tabId: 0 }))).toEqual({
    live: "capture",
    id: "c1",
    tabId: 0,
  })
  expect(Option.getOrUndefined(decodeCaptureRequest({ live: "capture", id: "c1", tabId: -1 }))).toBeUndefined()
  expect(Option.getOrUndefined(decodeCaptureRequest({ live: "capture", id: "c1", tabId: 1.5 }))).toBeUndefined()
  expect(Option.getOrUndefined(decodeCaptureRequest({ live: "capture", id: "c1" }))).toBeUndefined()
})

it("accepts only a PNG capture reply and known refusal reasons", () => {
  const png = "data:image/png;base64,iVBORw0KGgo="
  expect(Option.getOrUndefined(decodeCaptureReply({ live: "captured", id: "c1", dataUrl: png }))).toEqual({
    live: "captured",
    id: "c1",
    dataUrl: png,
  })
  expect(Option.getOrUndefined(decodeCaptureReply({ live: "captured", id: "c1", dataUrl: "data:image/jpeg;base64,abc" }))).toBeUndefined()
  expect(Option.getOrUndefined(decodeCaptureReply({ live: "refused", id: "c1", reason: "restricted" }))).toEqual({
    live: "refused",
    id: "c1",
    reason: "restricted",
  })
  expect(Option.getOrUndefined(decodeCaptureReply({ live: "refused", id: "c1", reason: "missing" }))).toBeUndefined()
  expect(Option.getOrUndefined(decodeCaptureReply({ live: "failed", id: "c1", reason: "capture" }))).toEqual({
    live: "failed",
    id: "c1",
    reason: "capture",
  })
})
