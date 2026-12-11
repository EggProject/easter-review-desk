export type KeyFocus = "field" | "button" | "other"

const BUTTON_KEYS = new Set([
  "Enter",
  " ",
  "ArrowUp",
  "ArrowDown",
  "ArrowLeft",
  "ArrowRight",
])

// A focused button keeps only the keys it acts on itself, so the letter keys of a screen
// still work after a click on a button.
export function screenTakesKey(key: string, focus: KeyFocus): boolean {
  if (focus === "field") return false
  if (focus === "button") return !BUTTON_KEYS.has(key)
  return true
}
