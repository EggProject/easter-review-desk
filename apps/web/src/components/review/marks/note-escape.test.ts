import { expect, it } from "vitest"
import { noteEscapeCancels } from "./note-escape"

it("cancels a note only on a non-composing Escape", () => {
  expect(noteEscapeCancels("Escape", false)).toBe(true)
  expect(noteEscapeCancels("Escape", true)).toBe(false)
  expect(noteEscapeCancels("Enter", false)).toBe(false)
  expect(noteEscapeCancels("Esc", false)).toBe(false)
})
