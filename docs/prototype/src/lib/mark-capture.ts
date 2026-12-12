export type CaptureState<D> = {
  draft: D | null
  active: { request: object; paneId: string } | null
  queued: string[]
}

type Effect =
  | { type: "sync"; paneId: string }
  | { type: "capture" }
  | { type: "clear-note" }
  | { type: "toast"; error: string }

type Event<D> =
  | {
      type: "draft"
      draft: D
      paneId: string
      picking: boolean
      hasElement: boolean
      request: object
    }
  | {
      type: "answer"
      request: object
      result: { ok: true; draft: D } | { ok: false; error: string }
    }
  | { type: "drop" }
  | { type: "unmount" }

export function markCapture<D extends { paneId: string }>(
  state: CaptureState<D>,
  event: Event<D>
): { state: CaptureState<D>; effects: Effect[] } {
  if (event.type === "draft") {
    if (state.active) {
      return {
        state: { ...state, queued: [...state.queued, event.paneId] },
        effects: [],
      }
    }
    if (!event.picking || !event.hasElement) {
      return { state, effects: [{ type: "sync", paneId: event.paneId }] }
    }
    return {
      state: {
        draft: event.draft,
        active: { request: event.request, paneId: event.paneId },
        queued: [],
      },
      effects: [{ type: "capture" }],
    }
  }
  if (event.type === "unmount") {
    return { state: { ...state, active: null, queued: [] }, effects: [] }
  }
  if (event.type === "answer" && state.active?.request !== event.request) {
    return { state, effects: [] }
  }
  let panes: string[] = []
  if (state.draft) panes = [state.draft.paneId]
  if (state.active) panes = [state.active.paneId, ...state.queued]
  const effects: Effect[] = panes.map((paneId) => ({ type: "sync", paneId }))
  if (event.type === "answer" && event.result.ok) {
    return {
      state: { draft: event.result.draft, active: null, queued: [] },
      effects,
    }
  }
  effects.push({ type: "clear-note" })
  if (event.type === "answer" && !event.result.ok) {
    effects.push({ type: "toast", error: event.result.error })
  }
  return { state: { draft: null, active: null, queued: [] }, effects }
}
