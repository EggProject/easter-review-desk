import { expect, it } from "@effect/vitest"
import { Effect } from "effect"
import { controlLabels, controlLanguage } from "../src/browser/controls.ts"

it.effect("uses the account language before the cached choice and ignores invalid values", () =>
  Effect.sync(() => {
    expect(controlLanguage("hu", "en")).toBe("hu")
    expect(controlLanguage("en", "hu")).toBe("en")
    expect(controlLanguage(undefined, "en")).toBe("en")
    expect(controlLanguage("other", "en")).toBe("en")
    expect(controlLanguage(null, 42)).toBe("hu")
  }))

it.effect("loads the real labels before the two clients mount the dialog", () =>
  Effect.gen(function* () {
    const english = yield* Effect.promise(() => controlLabels("en"))
    const hungarian = yield* Effect.promise(() => controlLabels("hu"))
    expect(english.title).toBe("Delete the comment on this image?")
    expect(english.cancel).toBe("Cancel")
    expect(hungarian.cancel).toBe("Mégse")
    expect(hungarian.title).not.toBe(english.title)
    expect(hungarian.description).not.toBe(english.description)
    expect(hungarian.confirm).not.toBe(english.confirm)
  }))
