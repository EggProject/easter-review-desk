import type { Rect } from "@easter-review-desk-mcp/contract/frame/messages"
import { anchorCore } from "@easter-review-desk-mcp/mark-engine/anchor"
import {
  pageMarks,
  type PageMark,
  type PickedDraft,
} from "@easter-review-desk-mcp/mark-engine/page-marks"
import type { LiveMark } from "./messages.ts"

export interface LiveOverlay {
  setPicking(picking: boolean): void
  accept(id: string): void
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
    holdInputWhileDraft: true,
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
          ...resolved.fractions,
        },
      ]
      engine.clearHover()
      show(accepted)
    },
    discard(id: string) {
      if (!resolve(id)) return
      engine.clearHover()
      show(accepted)
    },
    stop() {
      pending = null
      engine.setPicking(false)
      engine.clearHover()
      show(accepted)
    },
  }
}
