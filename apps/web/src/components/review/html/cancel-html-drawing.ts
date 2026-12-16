import type { RefObject } from "react"
import { flushSync } from "react-dom"

export function cancelHtmlDrawing(
  changeDrawing: (pressed: boolean) => void,
  toggle: RefObject<HTMLButtonElement | null>
) {
  // A queued frame draft can arrive before React commits the cancellation.
  flushSync(() => { changeDrawing(false) })
  toggle.current?.focus()
}
