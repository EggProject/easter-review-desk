import { describe, expect, it } from "vitest"
import { screenTakesKey } from "./screen-keys"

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
