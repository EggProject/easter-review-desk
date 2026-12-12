import { describe, expect, it } from "vitest"
import {
  findKeyHandler,
  keyEventPasses,
  keyWasHandled,
  screenTakesKey,
} from "./screen-keys"

const keyEvent = {
  key: "]",
  ctrlKey: false,
  metaKey: false,
  altKey: false,
  repeat: false,
}

describe("keyEventPasses", () => {
  it("rejects repeating events", () => {
    expect(keyEventPasses({ ...keyEvent, repeat: true })).toBe(false)
  })

  it("rejects Meta even when Alt would otherwise pass", () => {
    expect(keyEventPasses({ ...keyEvent, metaKey: true, altKey: true })).toBe(
      false
    )
  })

  it("accepts a single symbol typed with Alt or Control and Alt", () => {
    expect(keyEventPasses({ ...keyEvent, altKey: true })).toBe(true)
    expect(
      keyEventPasses({ ...keyEvent, key: "[", altKey: true, ctrlKey: true })
    ).toBe(true)
  })

  it("rejects letters, digits and named keys typed with Alt", () => {
    for (const key of ["a", "ő", "9", "١", "ArrowRight", "", "[]"])
      expect(keyEventPasses({ ...keyEvent, key, altKey: true })).toBe(false)
  })

  it("rejects Control without Alt", () => {
    expect(keyEventPasses({ ...keyEvent, ctrlKey: true })).toBe(false)
  })

  it("accepts unmodified keys", () => {
    expect(keyEventPasses({ ...keyEvent, key: "ArrowRight" })).toBe(true)
  })
})

describe("findKeyHandler", () => {
  it("looks up keys regardless of case", () => {
    const handler = () => undefined
    expect(findKeyHandler({ ArrowRight: handler }, "arrowRIGHT")).toBe(handler)
  })

  it("returns undefined for a missing key", () => {
    expect(findKeyHandler({ a: true }, "b")).toBeUndefined()
  })
})

describe("screenTakesKey", () => {
  it("takes every key when the focus is on neither a field nor a button", () => {
    expect(screenTakesKey("j", "other")).toBe(true)
    expect(screenTakesKey("Enter", "other")).toBe(true)
    expect(screenTakesKey("ArrowDown", "other")).toBe(true)
  })

  it("takes no key while the focus is in a field", () => {
    expect(screenTakesKey("j", "field")).toBe(false)
    expect(screenTakesKey("Escape", "field")).toBe(false)
  })

  it("takes letter keys and Escape while the focus is on a button", () => {
    expect(screenTakesKey("j", "button")).toBe(true)
    expect(screenTakesKey("]", "button")).toBe(true)
    expect(screenTakesKey("Escape", "button")).toBe(true)
  })

  it("leaves the keys a button acts on to the button", () => {
    for (const key of [
      "Enter",
      " ",
      "ArrowUp",
      "ArrowDown",
      "ArrowLeft",
      "ArrowRight",
    ])
      expect(screenTakesKey(key, "button")).toBe(false)
  })
})

describe("keyWasHandled", () => {
  it("counts a prevented default as handled on a field, a button and elsewhere", () => {
    for (const focus of ["field", "button", "other"] as const) {
      expect(keyWasHandled(true, focus)).toBe(true)
      expect(keyWasHandled(false, focus)).toBe(false)
    }
  })

  it("does not count the default a disabled button prevents for every key", () => {
    expect(keyWasHandled(true, "disabled-button")).toBe(false)
    expect(screenTakesKey("Escape", "disabled-button")).toBe(true)
    expect(screenTakesKey("j", "disabled-button")).toBe(true)
    expect(screenTakesKey("Enter", "disabled-button")).toBe(false)
  })
})
