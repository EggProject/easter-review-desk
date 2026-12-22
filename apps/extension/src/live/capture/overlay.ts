import type { MarkColor } from "@easter-review-desk/contract/domain/mark"
import { anchorCore } from "@easter-review-desk/mark-engine/anchor"
import {
  pageMarks,
  type PageMark,
  type PickedDraft,
} from "@easter-review-desk/mark-engine/page-marks"
import type { LiveMark } from "./messages.ts"
import { defaultMarkColor, type OverlayMark } from "./panel-message.ts"

declare const __LIVE_HOLD_INPUT_WHILE_DRAFT__: boolean

export interface LiveOverlay {
  restore(marks: readonly OverlayMark[]): void
  setPicking(picking: boolean): void
  accept(id: string): void
  setColor(id: string, color: MarkColor): void
  discard(id: string): boolean
  remove(id: string): void
  stop(): void
}

interface OverlayOptions {
  onMark(mark: LiveMark): void
  onCancel(): void
}

function pageMark({ id, selector, fractions, color }: OverlayMark, index: number): PageMark {
  return { id, selector, ...fractions, color, selected: false, n: index + 1 }
}

export function createLiveOverlay(options: OverlayOptions): LiveOverlay {
  let accepted: PageMark[] = []
  let pending: LiveMark | null = null
  const engine = pageMarks(anchorCore(), {
    holdInputWhileDraft: __LIVE_HOLD_INPUT_WHILE_DRAFT__,
    onCancel() {
      engine.setPicking(false)
      options.onCancel()
    },
    onDraft(draft: PickedDraft) {
      // Content scripts on plain HTTP pages have getRandomValues but lack randomUUID.
      const id = crypto.getRandomValues(new Uint32Array(4)).join("-")
      const mark: LiveMark = {
        id,
        kind: draft.kind,
        selector: draft.anchor.selector,
        text: draft.anchor.text,
        ...draft.view,
        fractions: draft.fractions,
      }
      pending = mark
      options.onMark(mark)
    },
  })

  function showAccepted() {
    // setMarks releases the draft while its screenshot is still pending.
    if (!pending) engine.setMarks({ visible: true, marks: accepted, draft: null })
  }

  function resolve(id: string): LiveMark | null {
    if (pending?.id !== id) return null
    const resolved = pending
    pending = null
    return resolved
  }

  return {
    restore(marks) {
      accepted = marks.map(pageMark)
      showAccepted()
    },
    setPicking(value: boolean) {
      engine.setPicking(value)
    },
    accept(id: string) {
      const resolved = resolve(id)
      if (!resolved) return
      accepted = [...accepted, pageMark({ ...resolved, color: defaultMarkColor }, accepted.length)]
      engine.clearHover()
      showAccepted()
    },
    setColor(id, color) {
      accepted = accepted.map((mark) => mark.id === id ? { ...mark, color } : mark)
      showAccepted()
    },
    discard(id: string) {
      if (!resolve(id)) return false
      engine.clearHover()
      showAccepted()
      return true
    },
    remove(id) {
      accepted = accepted
        .filter((mark) => mark.id !== id)
        .map((mark, index) => ({ ...mark, n: index + 1 }))
      showAccepted()
    },
    stop() {
      pending = null
      accepted = []
      engine.setPicking(false)
      engine.clearHover()
      showAccepted()
    },
  }
}
