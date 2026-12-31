import { config } from "@/config/settings.ts"
import { createLiveOverlay } from "@easter-review-desk/page-capture/overlay"
import type { LiveMark } from "@easter-review-desk/page-capture/messages"
import { MARK_ID_LIMIT } from "@easter-review-desk/extension-messages/mark-limits"
import { pageMarks, type PageMarks } from "@easter-review-desk/mark-target/page-marks"
import { expect, it } from "@effect/vitest"
import { afterEach, vi } from "vitest"

afterEach(() => {
  vi.unstubAllGlobals()
  vi.clearAllMocks()
})

const engine = vi.hoisted(() => ({
  setMarks: vi.fn<PageMarks["setMarks"]>(),
  setPicking: vi.fn(),
  clearHover: vi.fn(),
}))
vi.mock("@easter-review-desk/mark-anchor/anchor", () => ({ anchorCore: () => ({}) }))
vi.mock("@easter-review-desk/mark-target/page-marks", () => ({
  pageMarks: vi.fn(() => engine),
}))

function start() {
  vi.stubGlobal("__LIVE_HOLD_INPUT_WHILE_DRAFT__", config.holdInputWhileDraft)
  const onMark = vi.fn<(mark: LiveMark) => void>()
  const onCancel = vi.fn()
  const overlay = createLiveOverlay({ onMark, onCancel })
  const options = vi.mocked(pageMarks).mock.lastCall?.[1]
  if (!options) throw new Error("Missing page marking options")
  expect(options.holdInputWhileDraft).toBe(config.holdInputWhileDraft)
  overlay.setPicking(true)
  const pick = (selector: string) => {
    options.onDraft({
      kind: "element",
      anchor: { selector, text: "Pay" },
      view: { x: 0, y: 0, w: 0.5, h: 0.5 },
      fractions: { x: 0, y: 0, w: 1, h: 1 },
      width: 800,
    })
    const id = onMark.mock.lastCall?.[0].id
    if (!id) throw new Error("Missing mark id")
    return id
  }
  return { overlay, pick, options, onMark, onCancel }
}

it("keeps distinct mark IDs within the message limit on HTTP pages without randomUUID", () => {
  vi.stubGlobal("crypto", {
    getRandomValues: vi.fn((values: Uint32Array) => values.fill(0xffffffff))
      .mockImplementationOnce(values => values.fill(0)),
  })
  const { overlay, pick } = start()
  const first = pick("#cart")
  overlay.accept(first)
  const second = pick("#cart")
  overlay.accept(second)
  expect(first).not.toBe(second)
  for (const id of [first, second]) expect(id.length).toBeLessThanOrEqual(MARK_ID_LIMIT)
  expect(engine.setMarks.mock.lastCall?.[0].marks).toMatchObject([{ id: first, n: 1 }, { id: second, n: 2 }])
})

it("clears the accepted marks and ignores a late picture when the panel goes away", () => {
  const { overlay, pick } = start()
  overlay.accept(pick("#pay"))
  expect(engine.setMarks.mock.lastCall?.[0].marks).toHaveLength(1)
  const pending = pick("#cart")
  overlay.stop()
  overlay.accept(pending)
  expect(engine.setMarks.mock.lastCall?.[0].marks).toEqual([])
  expect(engine.setPicking).toHaveBeenLastCalledWith(false)
})

it("uses element fractions after a reload and numbers the next mark after restored marks", () => {
  const { overlay, options, pick, onMark } = start()
  const first = pick("#item")
  overlay.accept(first)
  const fractions = { x: 0.2, y: 0.3, w: 0.5, h: 0.1 }
  const view = { x: 0.05, y: 0.05, w: 0.2, h: 0.02 }
  options.onDraft({ kind: "area", anchor: { selector: "#cart", text: "Cart" }, fractions, view, width: 800 })
  const area = onMark.mock.lastCall?.[0]
  expect(area).toMatchObject({ fractions, ...view })
  if (!area) throw new Error("Missing area")
  overlay.accept(area.id)
  overlay.stop()
  const reloaded = start()
  const full = { x: 0, y: 0, w: 1, h: 1 }
  reloaded.overlay.restore([
    { id: first, selector: "#item", fractions: full, color: "blue" },
    { id: area.id, selector: area.selector, fractions: area.fractions, color: "purple" },
  ])
  const third = reloaded.pick("#pay")
  reloaded.overlay.accept(third)
  expect(engine.setMarks.mock.lastCall?.[0].marks).toMatchObject([
    { id: first, selector: "#item", ...full, color: "blue", n: 1 },
    { id: area.id, selector: "#cart", ...fractions, color: "purple", n: 2 },
    { id: third, selector: "#pay", n: 3 },
  ])
  reloaded.overlay.remove(area.id)
  expect(engine.setMarks.mock.lastCall?.[0].marks).toMatchObject([{ id: first, n: 1 }, { id: third, n: 2 }])
})

it("renumbers the surviving marks and keeps their anchors and colors", () => {
  const { overlay, pick } = start()
  const first = pick("#cart")
  overlay.accept(first)
  const middle = pick("#catalog")
  overlay.accept(middle)
  const last = pick("#pay")
  overlay.accept(last)
  overlay.setColor(last, "green")
  overlay.remove(middle)
  expect(engine.setMarks.mock.lastCall?.[0].marks).toMatchObject([
    { id: first, selector: "#cart", color: "blue", n: 1 },
    { id: last, selector: "#pay", color: "green", n: 2 },
  ])
  overlay.remove(middle)
  overlay.accept(pick("#address"))
  expect(engine.setMarks.mock.lastCall?.[0].marks).toMatchObject([
    { id: first, n: 1 }, { id: last, n: 2 }, { selector: "#address", n: 3 },
  ])
})

it("retains the pending picture across removal and tab deactivation", () => {
  const { overlay, pick } = start()
  const first = pick("#cart")
  overlay.accept(first)
  const pending = pick("#pay")
  overlay.remove(first)
  overlay.setPicking(false)
  expect(overlay.discard(first)).toBe(false)
  expect(engine.setMarks).toHaveBeenCalledOnce()
  overlay.accept(pending)
  expect(engine.setMarks.mock.lastCall?.[0].marks).toMatchObject([{ id: pending, n: 1 }])
})

it("releases a discarded picture once and keeps removal of earlier marks", () => {
  const { overlay, pick } = start()
  const first = pick("#cart")
  overlay.accept(first)
  const pending = pick("#pay")
  overlay.remove(first)
  expect(overlay.discard(pending)).toBe(true)
  expect(overlay.discard(pending)).toBe(false)
  expect(engine.setMarks.mock.lastCall?.[0].marks).toEqual([])
})

it("stops picking on Escape and informs the panel without losing accepted marks", () => {
  const { overlay, pick, options, onCancel } = start()
  const id = pick("#pay")
  overlay.accept(id)
  options.onCancel?.()
  expect(onCancel).toHaveBeenCalledOnce()
  expect(engine.setPicking).toHaveBeenLastCalledWith(false)
  overlay.setColor(id, "purple")
  expect(engine.setMarks.mock.lastCall?.[0].marks).toMatchObject([{ id, n: 1, color: "purple" }])
})
