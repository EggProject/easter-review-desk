import { config } from "@/config/settings.ts"
import { expect, it } from "@effect/vitest"
import { afterEach, vi } from "vitest"

afterEach(() => { vi.unstubAllGlobals() })

function initialOptions(): { onDraft(draft: unknown): void } | undefined {
  return undefined
}

const engine = vi.hoisted(() => ({
  options: initialOptions(),
  setMarks: vi.fn<(state: { marks: readonly unknown[] }) => void>(),
  setPicking: vi.fn(),
  clearHover: vi.fn(),
}))
vi.mock("@easter-review-desk/mark-engine/anchor", () => ({ anchorCore: () => ({}) }))
vi.mock("@easter-review-desk/mark-engine/page-marks", () => ({
  pageMarks: (_core: unknown, options: { onDraft(draft: unknown): void }) => {
    engine.options = options
    return engine
  },
}))

it("clears the accepted marks when the panel goes away", async () => {
  vi.stubGlobal("__LIVE_HOLD_INPUT_WHILE_DRAFT__", config.holdInputWhileDraft)
  const { createLiveOverlay } = await import("@/live/capture/overlay.ts")
  const marks: string[] = []
  const overlay = createLiveOverlay({ onMark: (mark) => { marks.push(mark.id) } })
  expect(engine.options).toMatchObject({ holdInputWhileDraft: config.holdInputWhileDraft })
  engine.options?.onDraft({
    kind: "box",
    anchor: { selector: "#pay", text: "Pay" },
    view: { x: 0, y: 0, w: 0.5, h: 0.5 },
    fractions: { x: 0, y: 0, w: 1, h: 1 },
  })
  overlay.accept(marks[0] ?? "")
  expect(engine.setMarks.mock.lastCall?.[0].marks).toHaveLength(1)
  overlay.stop()
  expect(engine.setMarks.mock.lastCall?.[0].marks).toEqual([])
  expect(engine.setPicking).toHaveBeenLastCalledWith(false)
})
