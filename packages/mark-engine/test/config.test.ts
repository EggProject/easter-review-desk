import { expect, it } from "@effect/vitest"
import { Effect } from "effect"
import { afterEach, vi } from "vitest"
import { decodeConfig, markConfig } from "@easter-review-desk/mark-target/config"
import { pageWithoutFrames, StubNode } from "./frame-test-page.ts"

it.effect("requires exactly the documented fields at both levels", () =>
  Effect.sync(() => {
    const reject = (input: unknown) => { expect(() => decodeConfig(input)).toThrow() }
    for (const invalid of [null, [], 0, "{}", { ...markConfig, typo: true }]) reject(invalid)
    for (const [group, values] of Object.entries(markConfig)) {
      const root = { ...markConfig }
      Reflect.deleteProperty(root, group)
      reject(root)
      reject({ ...root, [group]: null })
      reject({ ...root, [group]: { ...values, typo: true } })
      const masked = { ...markConfig, typo: true }
      Object.defineProperty(masked, group, { enumerable: false })
      reject(masked)
      for (const key of Object.keys(values)) {
        const partial = { ...values }
        Reflect.deleteProperty(partial, key)
        reject({ ...root, [group]: partial })
        reject({ ...root, [group]: { ...values, [key]: null } })
        const hidden = { ...values, typo: true }
        Object.defineProperty(hidden, key, { enumerable: false })
        reject({ ...root, [group]: hidden })
      }
    }
  }))

it.effect("rejects unsupported DOM values, invalid measurements and conflicting test cases", () =>
  Effect.sync(() => {
    const { timing, geometry, overlay, cancel, test } = markConfig
    for (const patch of [
      { timing: { ...timing, redrawMs: -1 } },
      { timing: { ...timing, redrawMs: 2 ** 31 } },
      { geometry: { ...geometry, edgeTolerancePx: NaN } },
      { geometry: { ...geometry, dragPx: -1 } },
      { geometry: { ...geometry, widthTolerancePx: Infinity } },
      { overlay: { ...overlay, shadowMode: "hidden" } },
      { overlay: { ...overlay, revealBlock: "middle" } },
      { overlay: { ...overlay, zIndex: 2 ** 31 } },
      { overlay: { ...overlay, zIndex: 0.5 } },
      { cancel: { ...cancel, event: "keypress" } },
      { cancel: { ...cancel, key: "Esc" } },
      { cancel: { ...cancel, key: "" } },
      { palette: { ...markConfig.palette, red: { ...markConfig.palette.red, value: "red" } } },
      { palette: { ...markConfig.palette, blue: { ...markConfig.palette.blue, typo: "oklch(1 0 0)" } } },
      { palette: { ...markConfig.palette, green: { value: markConfig.palette.green.value } } },
      { test: { ...test, unmatchedWidthPx: test.offeredWidthsPx[0] } },
      ...[[], [0], [1], [20, 20], [20, "30"]].map((offeredWidthsPx) => ({ test: { ...test, offeredWidthsPx } })),
    ]) expect(() => decodeConfig({ ...markConfig, ...patch })).toThrow()
  }))

it.effect("accepts the timer and stacking limits and rejects a match at the tolerance boundary", () =>
  Effect.sync(() => {
    const input = {
      ...markConfig,
      timing: { redrawMs: 0x7fffffff },
      geometry: { ...markConfig.geometry, widthTolerancePx: 2 },
      test: { ...markConfig.test, offeredWidthsPx: [4, 9], unmatchedWidthPx: 12 },
    }
    for (const zIndex of [-0x80000000, 0x7fffffff])
      expect(() => decodeConfig({ ...input, overlay: { ...input.overlay, zIndex } })).not.toThrow()
    expect(() => decodeConfig({ ...input, test: { ...input.test, unmatchedWidthPx: 11 } })).toThrow()
  }))

it.effect("accepts zero and freezes all configuration groups", () =>
  Effect.sync(() => {
    const zero = decodeConfig({
      ...markConfig,
      timing: { redrawMs: 0 },
      geometry: { dragPx: 0, widthTolerancePx: 0, edgeTolerancePx: 0 },
    })
    expect(zero.timing.redrawMs).toBe(0)
    for (const part of [zero, ...Object.values(zero), ...Object.values(zero.palette), zero.test.offeredWidthsPx])
      expect(Object.isFrozen(part)).toBe(true)
  }))

afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
  vi.doUnmock("@easter-review-desk/mark-drawing/config.json")
  vi.doUnmock("@easter-review-desk/mark-target/config")
  vi.resetModules()
})

it("applies an alternate JSON file to the frame, geometry and redraw deadline", async () => {
  vi.resetModules()
  vi.doMock("@easter-review-desk/mark-drawing/config.json", () => ({ default: {
    timing: { redrawMs: 7 },
    geometry: { dragPx: 3, widthTolerancePx: 2, edgeTolerancePx: 0 },
    overlay: { visible: false, picking: true, shadowMode: "open", zIndex: 0, revealBlock: "end" },
    cancel: { key: "Enter", event: "keyup" },
    palette: {
      red: { value: "oklch(0.1 0.1 10)", foreground: "oklch(0.9 0 0)" },
      blue: { value: "oklch(0.2 0.2 20)", foreground: "oklch(0.8 0 0)" },
      green: { value: "oklch(0.3 0.1 30)", foreground: "oklch(0.7 0 0)" },
      yellow: { value: "oklch(0.4 0.1 40)", foreground: "oklch(0.6 0 0)" },
      purple: { value: "oklch(0.5 0.1 50)", foreground: "oklch(0.5 0 0)" },
    },
    test: { scrollOffsetPx: 0, offeredWidthsPx: [90, 150, 92], unmatchedWidthPx: 100 },
  } }))
  const { anchorCore } = await import("@easter-review-desk/mark-anchor/anchor")
  const { frameMarks } = await import("@easter-review-desk/mark-target/frame-marks")
  const { offeredWidth } = await import("@easter-review-desk/mark-drawing/width")
  const { markConfig: alternate } = await import("@easter-review-desk/mark-target/config")
  expect(offeredWidth(92, alternate.test.offeredWidthsPx)).toBe(90)
  expect(offeredWidth(88, alternate.test.offeredWidthsPx)).toBe(90)
  expect(offeredWidth(87, alternate.test.offeredWidthsPx)).toBeUndefined()
  expect(offeredWidth(alternate.test.unmatchedWidthPx, alternate.test.offeredWidthsPx)).toBeUndefined()

  const page = pageWithoutFrames()
  const target = page.body.appendChild(new StubNode("DIV"))
  target.id = "item"
  page.hit = target
  const core = anchorCore()
  const bounds = target.getBoundingClientRect()
  expect(core.enclosing(target, bounds, () => bounds, page.body)).toBe(target)
  expect(core.enclosing(target, { ...bounds, left: bounds.left - 1 }, () => bounds, page.body)).toBe(page.body)
  frameMarks(core, "token", "https://desk.example")
  expect(page.attachShadow).toHaveBeenCalledWith({ mode: "open" })
  expect(page.html.children.at(-1)?.style.cssText).toContain("z-index:0")
  expect(page.html.style.touchAction).toBe("none")
  page.key("Escape", "keydown")
  page.key("Enter", "keydown")
  expect(page.posted.map((message) => message.desk)).toEqual(["ready"])
  page.key("Enter", "keyup")
  expect(page.posted.at(-1)?.desk).toBe("draft-cancel")
  page.pointer("pointerdown")
  page.pointer("pointerup", { clientX: 18 })
  const messages = () => page.posted.map((message) => message.desk)
  vi.advanceTimersByTime(6)
  expect(messages()).toEqual(["ready", "draft-cancel"])
  vi.advanceTimersByTime(1)
  expect(messages()).toEqual(["ready", "draft-cancel", "status"])
  expect(messages()).not.toContain("draft")
  page.present()
  expect(messages().filter((kind) => kind === "draft")).toHaveLength(1)
  const draft = page.posted.at(-1)
  expect(draft?.desk).toBe("draft")
  expect(draft?.desk === "draft" && draft.w).toBeCloseTo(0.03)
  page.send({ desk: "marks", visible: true, draft: null, marks: [
    { id: "m", selector: "#item", selected: false, n: 1, x: 0, y: 0, w: 1, h: 1 },
  ] })
  page.send({ desk: "mode", picking: false })
  page.runFrame()
  expect(page.shadow.children).toHaveLength(1)
  expect(page.shadow.children[0]?.style.cssText).toContain("solid oklch(0.2 0.2 20)")
  expect(page.shadow.children[0]?.children[0]?.style.cssText).toContain(
    "background:oklch(0.2 0.2 20);color:oklch(0.8 0 0);")
  page.send({ desk: "reveal", id: "m" })
  expect(target.scrollIntoView).toHaveBeenCalledWith({ block: "end" })
  expect(page.html.style.touchAction).toBe("")
})

it("reads initial visibility while the list is empty", async () => {
  vi.resetModules()
  const visible = vi.fn(() => false)
  vi.doMock("@easter-review-desk/mark-target/config", () => ({ markConfig: {
    ...markConfig, overlay: { ...markConfig.overlay, get visible() { return visible() } },
  } }))
  const { anchorCore } = await import("@easter-review-desk/mark-anchor/anchor")
  const { frameMarks } = await import("@easter-review-desk/mark-target/frame-marks")
  const page = pageWithoutFrames()
  frameMarks(anchorCore(), "token", "https://desk.example")
  expect(visible).toHaveBeenCalled()
  page.runFrame()
  expect(page.shadow.children).toHaveLength(0)
})

it("keeps a stationary click and schedules a zero-delay redraw asynchronously", async () => {
  vi.resetModules()
  vi.doMock("@easter-review-desk/mark-drawing/config.json", () => ({ default: {
    ...markConfig,
    timing: { redrawMs: 0 },
    geometry: { dragPx: 0, edgeTolerancePx: 0, widthTolerancePx: 0 },
  } }))
  const { anchorCore } = await import("@easter-review-desk/mark-anchor/anchor")
  const { pageMarks } = await import("@easter-review-desk/mark-target/page-marks")
  const { sameWidth } = await import("@easter-review-desk/mark-drawing/width")
  expect(sameWidth(10, 10)).toBe(true)
  expect(sameWidth(10, 11)).toBe(false)
  const page = pageWithoutFrames()
  const events: string[] = []
  const marks = pageMarks(anchorCore(), {
    onStatus: () => { events.push("status") },
    onDraft: (draft) => { events.push(draft.kind) },
  })
  marks.setPicking(true)
  page.pointer("pointerdown")
  page.pointer("pointerup")
  expect(events).toEqual([])
  vi.advanceTimersByTime(0)
  expect(events).toEqual(["status"])
  page.present()
  expect(events).toEqual(["status", "element"])
  page.pointer("pointerdown")
  page.pointer("pointerup", { clientX: 16 })
  page.present()
  expect(events).toEqual(["status", "element", "area"])
})

it.effect("validates the fixture offset as a nonnegative safe integer", () =>
  Effect.sync(() => {
    const withOffset = (scrollOffsetPx: unknown) =>
      decodeConfig({ ...markConfig, test: { ...markConfig.test, scrollOffsetPx } })
    for (const offset of [-1, 0.1, "0", Infinity, NaN, Number.MAX_SAFE_INTEGER + 1])
      expect(() => withOffset(offset)).toThrow()
    for (const offset of [0, Number.MAX_SAFE_INTEGER])
      expect(withOffset(offset).test.scrollOffsetPx).toBe(offset)
  }))

it.each([markConfig.test.scrollOffsetPx, 0, 37])("renders the row scroll subtraction at %i px", async (scrollOffsetPx) => {
  vi.resetModules()
  vi.doMock("@easter-review-desk/mark-drawing/config.json", () => ({ default: {
    ...markConfig, test: { ...markConfig.test, scrollOffsetPx },
  } }))
  const { renderPage } = await import("./html-anchor/serve.ts")
  const html = renderPage()
  expect(html).not.toContain("__SCROLL_OFFSET_PX__")
  expect(html).toContain(`doboz.scrollTop = sor.offsetTop - doboz.offsetTop - ${String(scrollOffsetPx)}\n`)
})
