export type KeyFocus = "field" | "button" | "disabled-button" | "other"

export function noteEscapeCancels(key: string, composing: boolean): boolean {
  return key === "Escape" && !composing
}

export function classifyKeyFocus(
  closest: (selector: string) => boolean
): KeyFocus {
  if (
    closest(
      'input, textarea, select, [contenteditable], [role="menu"], [role="listbox"]'
    )
  )
    return "field"
  if (closest('button[aria-disabled="true"]')) return "disabled-button"
  if (closest('[role="tablist"], [role="radiogroup"], button')) return "button"
  return "other"
}

// A disabled button that keeps the focus prevents the default of every key but Tab and acts on
// none, so there a prevented default does not mean that somebody handled the key.
export function keyWasHandled(
  defaultPrevented: boolean,
  focus: KeyFocus
): boolean {
  return defaultPrevented && focus !== "disabled-button"
}

type ScreenKeyEvent = {
  key: string
  ctrlKey: boolean
  metaKey: boolean
  altKey: boolean
  repeat: boolean
}

export function keyEventPasses({
  key,
  ctrlKey,
  metaKey,
  altKey,
  repeat,
}: ScreenKeyEvent): boolean {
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
  if (focus === "button" || focus === "disabled-button")
    return !BUTTON_KEYS.has(key)
  return true
}

export function screenKeyHandler({
  taken,
  defaultPrevented,
  focus,
  event,
  modalOpen,
  keys,
}: {
  taken: boolean
  defaultPrevented: boolean
  focus: KeyFocus
  event: ScreenKeyEvent
  modalOpen: boolean
  keys: Record<string, () => void>
}): (() => void) | undefined {
  if (taken) return undefined
  if (keyWasHandled(defaultPrevented, focus)) return undefined
  if (!keyEventPasses(event)) return undefined
  if (!screenTakesKey(event.key, focus)) return undefined
  if (modalOpen) return undefined
  return findKeyHandler(keys, event.key)
}
