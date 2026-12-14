import { describe, expect, it } from "vitest"
import {
  classifyKeyFocus,
  keyWasHandled,
  noteEscapeCancels,
  screenKeyHandler,
  screenTakesKey,
} from "./screen-keys"

describe("screen-keys", () => {
  it("cancels note only on non-composing Escape", () => {
    expect(noteEscapeCancels("Escape", false)).toBe(true)
    expect(noteEscapeCancels("Escape", true)).toBe(false)
    expect(noteEscapeCancels("Enter", false)).toBe(false)
  })

  it("classifies field, disabled button, tablist/radiogroup/button, and other", () => {
    expect(classifyKeyFocus((s) => s.includes("input"))).toBe("field")
    expect(classifyKeyFocus((s) => s.includes("aria-disabled"))).toBe(
      "disabled-button"
    )
    expect(classifyKeyFocus((s) => s.includes("radiogroup"))).toBe("button")
    expect(classifyKeyFocus(() => false)).toBe("other")
  })

  it("lets focused buttons keep arrows, Enter and Space while passing Escape", () => {
    expect(screenTakesKey("ArrowRight", "button")).toBe(false)
    expect(screenTakesKey("Enter", "button")).toBe(false)
    expect(screenTakesKey(" ", "button")).toBe(false)
    expect(screenTakesKey("Escape", "button")).toBe(true)
    expect(screenTakesKey("Escape", "field")).toBe(false)
  })

  it("ignores prevented default on disabled buttons and blocks when modal is open", () => {
    const baseEvent = {
      key: "Escape",
      ctrlKey: false,
      metaKey: false,
      altKey: false,
      repeat: false,
    }
    const handler = () => {}

    expect(keyWasHandled(true, "disabled-button")).toBe(false)
    expect(keyWasHandled(true, "button")).toBe(true)

    expect(
      screenKeyHandler({
        taken: false,
        defaultPrevented: true,
        focus: "disabled-button",
        event: baseEvent,
        modalOpen: false,
        keys: { Escape: handler },
      })
    ).toBe(handler)

    expect(
      screenKeyHandler({
        taken: false,
        defaultPrevented: false,
        focus: "button",
        event: baseEvent,
        modalOpen: true,
        keys: { Escape: handler },
      })
    ).toBeUndefined()
  })
})
