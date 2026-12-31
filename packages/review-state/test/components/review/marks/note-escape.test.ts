import { config } from "@easter-review-desk/review-state/config"
import { expect, it } from "vitest"
import { noteEscapeCancels } from "@easter-review-desk/review-state/components/review/marks/note-escape"

it("cancels a note only on a non-composing cancel key", () => {
  expect(noteEscapeCancels(config.keys.cancel, false)).toBe(true)
  expect(noteEscapeCancels(config.keys.cancel, true)).toBe(false)
  expect(noteEscapeCancels("Enter", false)).toBe(false)
  expect(noteEscapeCancels("Esc", false)).toBe(false)
})
