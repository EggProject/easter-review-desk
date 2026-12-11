import { useEffect, useRef } from "react"
import { screenTakesKey, type KeyFocus } from "@/lib/screen-keys"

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
      if (
        event.ctrlKey ||
        event.metaKey ||
        event.altKey ||
        event.defaultPrevented
      )
        return
      if (!screenTakesKey(event.key, keyFocus(event.target))) return
      if (document.querySelector('[role="dialog"], [role="alertdialog"]'))
        return
      const entry = Object.entries(current.current).find(
        ([key]) => key.toLowerCase() === event.key.toLowerCase()
      )
      if (entry) {
        event.preventDefault()
        entry[1]()
      }
    }
    window.addEventListener("keydown", handle)
    return () => window.removeEventListener("keydown", handle)
  }, [])
}
