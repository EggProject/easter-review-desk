import { describe, expect, it } from "vitest"
import {
  classifyKeyFocus,
  findKeyHandler,
  noteEscapeCancels,
  keyEventPasses,
  keyWasHandled,
  screenKeyHandler,
  screenTakesKey,
} from "./screen-keys"

const keyEvent = {
  key: "]",
  ctrlKey: false,
  metaKey: false,
  altKey: false,
  repeat: false,
}

describe("screenKeyHandler", () => {
  const handler = () => undefined
  const input = {
    taken: false,
    defaultPrevented: false,
    focus: "other",
    event: { ...keyEvent, key: "J" },
    modalOpen: false,
    keys: { j: handler },
  } as const

  it("ignores an event taken by another listener", () => {
    expect(screenKeyHandler({ ...input, taken: true })).toBeUndefined()
    expect(
      screenKeyHandler({
        ...input,
        taken: true,
        defaultPrevented: true,
        focus: "disabled-button",
      })
    ).toBeUndefined()
  })

  it("honors a prevented default except on a disabled button", () => {
    const prevented = { ...input, defaultPrevented: true }
    expect(screenKeyHandler(prevented)).toBeUndefined()
    expect(screenKeyHandler({ ...prevented, focus: "disabled-button" })).toBe(
      handler
    )
  })

  it("ignores a key event that does not pass", () => {
    expect(
      screenKeyHandler({ ...input, event: { ...input.event, repeat: true } })
    ).toBeUndefined()
  })

  it("ignores a key kept by the focused element", () => {
    expect(screenKeyHandler({ ...input, focus: "field" })).toBeUndefined()
  })

  it("ignores a key while a modal is open", () => {
    expect(screenKeyHandler({ ...input, modalOpen: true })).toBeUndefined()
  })

  it("returns undefined for a key without a screen handler", () => {
    expect(
      screenKeyHandler({ ...input, event: { ...input.event, key: "k" } })
    ).toBeUndefined()
  })

  it("returns the screen handler regardless of key case", () => {
    expect(screenKeyHandler(input)).toBe(handler)
    expect(
      screenKeyHandler({
        ...input,
        keys: { J: handler },
        event: { ...input.event, key: "j" },
      })
    ).toBe(handler)
  })
})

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

describe("noteEscapeCancels", () => {
  it("cancels on Escape", () => {
    expect(noteEscapeCancels("Escape", false)).toBe(true)
  })

  it("leaves other keys alone", () => {
    expect(noteEscapeCancels("Enter", false)).toBe(false)
  })

  it("leaves Escape alone during composition", () => {
    expect(noteEscapeCancels("Escape", true)).toBe(false)
  })
})

describe("classifyKeyFocus", () => {
  function classify(...matches: string[]) {
    return classifyKeyFocus((selector) =>
      selector.split(", ").some((part) => matches.includes(part))
    )
  }

  it("classifies a text field before its surrounding widget", () => {
    expect(classify("textarea", '[role="tablist"]')).toBe("field")
  })

  it("classifies menus and listboxes as fields", () => {
    expect(classify('[role="menu"]')).toBe("field")
    expect(classify('[role="listbox"]')).toBe("field")
  })

  it("classifies a disabled button before its surrounding widget", () => {
    expect(classify('button[aria-disabled="true"]', '[role="tablist"]')).toBe(
      "disabled-button"
    )
  })

  it("classifies a button", () => {
    expect(classify("button")).toBe("button")
  })

  it("classifies a tab as a button", () => {
    expect(classify('[role="tablist"]', "button")).toBe("button")
  })

  it("classifies a radio as a button", () => {
    expect(classify('[role="radiogroup"]')).toBe("button")
  })

  it("classifies anything else as other", () => {
    expect(classify()).toBe("other")
  })
})
