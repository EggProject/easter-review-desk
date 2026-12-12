import { useEffect, useRef } from "react"
import {
  classifyKeyFocus,
  findKeyHandler,
  keyEventPasses,
  keyWasHandled,
  screenTakesKey,
  type KeyFocus,
} from "@/lib/screen-keys"

// The keys one of the screen handlers took: the first handler wins, also where the default was
// prevented before any of them ran.
const taken = new WeakSet<KeyboardEvent>()

function keyFocus(target: EventTarget | null): KeyFocus {
  if (!(target instanceof Element)) return "other"
  return classifyKeyFocus((selector) => !!target.closest(selector))
}

export function useScreenKeys(keys: Record<string, () => void>) {
  const current = useRef(keys)
  useEffect(() => {
    current.current = keys
  }, [keys])
  useEffect(() => {
    function handle(event: KeyboardEvent) {
      const focus = keyFocus(event.target)
      if (taken.has(event) || keyWasHandled(event.defaultPrevented, focus))
        return
      if (!keyEventPasses(event) || !screenTakesKey(event.key, focus)) return
      if (
        document.querySelector(
          '[data-slot="dialog-content"], [data-slot="sheet-content"], [data-slot="alert-dialog-content"]'
        )
      )
        return
      const handler = findKeyHandler(current.current, event.key)
      if (handler) {
        taken.add(event)
        event.preventDefault()
        handler()
      }
    }
    window.addEventListener("keydown", handle)
    return () => window.removeEventListener("keydown", handle)
  }, [])
}
