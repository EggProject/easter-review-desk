import { noteEscapeCancels } from "@easter-review-desk/review-state/components/review/marks/note-escape"
import type { KeyboardEvent } from "react"

export function cancelNoteOnEscape(
  event: KeyboardEvent<HTMLTextAreaElement>,
  cancel: () => void
) {
  if (!noteEscapeCancels(event.key, event.nativeEvent.isComposing)) return
  event.preventDefault()
  event.stopPropagation()
  cancel()
}
