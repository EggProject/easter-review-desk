import { useEffect, useRef } from "react"
import {
  classifyKeyFocus,
  screenKeyHandler,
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
      const { key, ctrlKey, metaKey, altKey, repeat, defaultPrevented } = event
      const focus = keyFocus(event.target)
      const modalOpen = Boolean(
        document.querySelector(
          '[data-slot="dialog-content"], [data-slot="sheet-content"], [data-slot="alert-dialog-content"]'
        )
      )
      const handler = screenKeyHandler({
        taken: taken.has(event),
        defaultPrevented,
        focus,
        event: { key, ctrlKey, metaKey, altKey, repeat },
        modalOpen,
        keys: current.current,
      })
      if (handler) {
        taken.add(event)
        event.preventDefault()
        handler()
      }
    }
    window.addEventListener("keydown", handle)
    return () => {
      window.removeEventListener("keydown", handle)
    }
  }, [])
}
