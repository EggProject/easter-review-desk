import { config } from "../../../config"
import type { KeyboardEvent } from "react"

export function noteEscapeCancels(key: string, composing: boolean): boolean {
  return key === config.keys.cancel && !composing
}

export function cancelNoteOnEscape(
  event: KeyboardEvent<HTMLTextAreaElement>,
  cancel: () => void
) {
  if (!noteEscapeCancels(event.key, event.nativeEvent.isComposing)) return
  event.preventDefault()
  event.stopPropagation()
  cancel()
}
