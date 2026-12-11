import { useEffect, useRef } from "react"
import {
  findKeyHandler,
  keyEventPasses,
  screenTakesKey,
  type KeyFocus,
} from "@/lib/screen-keys"

function keyFocus(target: EventTarget | null): KeyFocus {
  if (!(target instanceof Element)) return "other"
  if (
    target.closest(
      'input, textarea, select, [contenteditable], [role="menu"], [role="listbox"], [role="radiogroup"], [role="tablist"]'
    )
  )
    return "field"
  if (target.closest("button")) return "button"
  return "other"
}

export function useScreenKeys(keys: Record<string, () => void>) {
  const current = useRef(keys)
  useEffect(() => {
    current.current = keys
  }, [keys])
  useEffect(() => {
    function handle(event: KeyboardEvent) {
      if (event.defaultPrevented || !keyEventPasses(event)) return
      if (!screenTakesKey(event.key, keyFocus(event.target))) return
      if (
        document.querySelector(
          '[data-slot="dialog-content"], [data-slot="sheet-content"], [data-slot="alert-dialog-content"]'
        )
      )
        return
      const handler = findKeyHandler(current.current, event.key)
      if (handler) {
        event.preventDefault()
        handler()
      }
    }
    window.addEventListener("keydown", handle)
    return () => window.removeEventListener("keydown", handle)
  }, [])
}
