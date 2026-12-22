import type { MarkColor } from "@easter-review-desk/contract/domain/mark"
import type { Rect } from "@easter-review-desk/contract/frame/messages"
import { anchorCore } from "@easter-review-desk/mark-engine/anchor"
import {
  pageMarks,
  type PageMark,
  type PickedDraft,
} from "@easter-review-desk/mark-engine/page-marks"
import type { LiveMark } from "./messages.ts"
import { defaultMarkColor } from "./panel-message.ts"

declare const __LIVE_HOLD_INPUT_WHILE_DRAFT__: boolean

export interface LiveOverlay {
  setPicking(picking: boolean): void
  accept(id: string): void
  setColor(id: string, color: MarkColor): void
  discard(id: string): void
  stop(): void
}

interface OverlayOptions {
  onMark(mark: LiveMark): void
}

interface PendingMark {
  id: string
  selector: string
  fractions: Rect
}

export function createLiveOverlay(options: OverlayOptions): LiveOverlay {
  let accepted: PageMark[] = []
  let pending: PendingMark | null = null
  const engine = pageMarks(anchorCore(), {
    holdInputWhileDraft: __LIVE_HOLD_INPUT_WHILE_DRAFT__,
    onDraft(draft: PickedDraft) {
      const id = crypto.randomUUID()
      const mark: LiveMark = {
        id,
        kind: draft.kind,
        selector: draft.anchor.selector,
        text: draft.anchor.text,
        x: draft.view.x,
        y: draft.view.y,
        w: draft.view.w,
        h: draft.view.h,
      }
      pending = {
        id,
        selector: draft.anchor.selector,
        fractions: draft.fractions,
      }
      options.onMark(mark)
    },
  })

  function show(marks: PageMark[]) {
    engine.setMarks({ visible: true, marks, draft: null })
  }

  function resolve(id: string): PendingMark | null {
    if (pending?.id !== id) return null
    const resolved = pending
    pending = null
    return resolved
  }

  return {
    setPicking(value: boolean) {
      engine.setPicking(value)
    },
    accept(id: string) {
      const resolved = resolve(id)
      if (!resolved) return
      accepted = [
        ...accepted,
        {
          id: resolved.id,
          n: accepted.length + 1,
          selector: resolved.selector,
          selected: false,
          color: defaultMarkColor,
          ...resolved.fractions,
        },
      ]
      engine.clearHover()
      show(accepted)
    },
    setColor(id, color) {
      accepted = accepted.map((mark) => mark.id === id ? { ...mark, color } : mark)
      // setMarks releases the draft while its screenshot is still pending.
      if (!pending) show(accepted)
    },
    discard(id: string) {
      if (!resolve(id)) return
      engine.clearHover()
      show(accepted)
    },
    // The panel is gone, so its marks are gone too: the next panel starts clean.
    stop() {
      pending = null
      accepted = []
      engine.setPicking(false)
      engine.clearHover()
      show(accepted)
    },
  }
}
