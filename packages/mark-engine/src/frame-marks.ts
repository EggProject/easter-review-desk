import type { DeskMessage, FrameMessage, Rect } from "@easter-review-desk-mcp/contract/frame/messages"
import type { anchorCore } from "./anchor.ts"
import { pageMarks } from "./page-marks.ts"

export function frameMarks(core: ReturnType<typeof anchorCore>, token: string, deskOrigin: string) {
  const parent = window.parent
  if (parent === window) return
  type ContractMarks = Extract<DeskMessage, { desk: "marks" }>
  type Marks = Omit<ContractMarks, "marks"> & {
    marks: (Omit<ContractMarks["marks"][number], "color"> & { color?: string })[]
  }
  type Incoming = Marks | Exclude<DeskMessage, ContractMarks>
  function record(value: unknown): value is Record<string, unknown> {
    return typeof value === "object" && value !== null && !Array.isArray(value)
  }
  function rect(value: unknown): value is Record<string, unknown> & Rect {
    return record(value) && [value.x, value.y, value.w, value.h].every(
      (part) => typeof part === "number" && Number.isFinite(part)
    )
  }
  function incoming(value: unknown): value is Incoming {
    if (!record(value)) return false
    switch (value.desk) {
      case "mode": return typeof value.picking === "boolean"
      case "reveal": return typeof value.id === "string"
      case "marks":
        return typeof value.visible === "boolean" && Array.isArray(value.marks) &&
          Array.from(value.marks).every((mark: unknown) => rect(mark) &&
            typeof mark.id === "string" && typeof mark.n === "number" &&
            typeof mark.selector === "string" && typeof mark.selected === "boolean" &&
            (mark.color === undefined || typeof mark.color === "string")) &&
          (value.draft === null || (rect(value.draft) && typeof value.draft.selector === "string"))
      default: return false
    }
  }
  function post(message: FrameMessage) {
    parent.postMessage({ ...message, token }, deskOrigin)
  }
  const marks = pageMarks(core, {
    onDraft(draft) {
      post({
        desk: "draft",
        anchor: draft.anchor,
        width: draft.width,
        view: draft.view,
        ...draft.fractions,
      })
    },
    onStatus(status) {
      post({ desk: "status", width: status.width, found: status.found })
    },
    onCancel() {
      post({ desk: "draft-cancel" })
    },
  })
  window.addEventListener(
    "message",
    (event: MessageEvent<unknown>) => {
      if (!event.isTrusted || event.source !== parent || !incoming(event.data)) return
      const message = event.data
      switch (message.desk) {
        case "marks":
          marks.setMarks(message)
          break
        case "mode":
          marks.setPicking(message.picking)
          break
        case "reveal":
          marks.reveal(message.id)
          break
      }
    }
  )
  const ready = () => {
    post({ desk: "ready" })
  }
  if (document.readyState === "loading")
    document.addEventListener("DOMContentLoaded", ready, { once: true })
  else ready()
}
