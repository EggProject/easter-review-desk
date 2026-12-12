import type { KeyboardEvent } from "react"
import { noteEscapeCancels } from "@/lib/screen-keys"

export function cancelNoteOnEscape(
  event: KeyboardEvent<HTMLTextAreaElement>,
  cancel: () => void
) {
  if (!noteEscapeCancels(event.key, event.nativeEvent.isComposing)) return
  event.preventDefault()
  event.stopPropagation()
  cancel()
}
