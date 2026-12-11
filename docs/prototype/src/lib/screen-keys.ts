export type KeyFocus = "field" | "button" | "other"

export function keyEventPasses({
  key,
  ctrlKey,
  metaKey,
  altKey,
  repeat,
}: {
  key: string
  ctrlKey: boolean
  metaKey: boolean
  altKey: boolean
  repeat: boolean
}): boolean {
  if (repeat || metaKey) return false
  if (altKey) return /^[^\p{L}\p{Nd}]$/u.test(key)
  return !ctrlKey
}

export function findKeyHandler<T>(
  keys: Record<string, T>,
  key: string
): T | undefined {
  const normalized = key.toLowerCase()
  return Object.entries(keys).find(
    ([name]) => name.toLowerCase() === normalized
  )?.[1]
}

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
