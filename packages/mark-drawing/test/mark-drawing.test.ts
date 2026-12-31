import { afterEach, expect, it, vi } from "vitest"
import { createMarkLayer } from "@easter-review-desk/mark-drawing/mark-drawing"
import { palette } from "@easter-review-desk/mark-drawing/palette"

afterEach(() => { vi.unstubAllGlobals() })

it("paints a positioned badge in the saved colour and clears the layer", () => {
  const shadow = { appendChild: vi.fn(), replaceChildren: vi.fn() }
  const layer = { style: {}, attachShadow: vi.fn(() => shadow) }
  const rectangle = { style: { cssText: "" }, appendChild: vi.fn() }
  const badge = { style: { cssText: "" }, textContent: "" }
  const createElement = vi.fn().mockReturnValueOnce(layer)
    .mockReturnValueOnce(rectangle).mockReturnValueOnce(badge)
  vi.stubGlobal("document", { createElement, documentElement: { appendChild: vi.fn() } })
  const drawing = createMarkLayer({ zIndex: 123, shadowMode: "closed" })
  expect(layer.attachShadow).toHaveBeenCalledWith({ mode: "closed" })
  drawing.box({ left: 8, top: 16, width: 48, height: 24 }, true, false, 5, "green")
  expect(shadow.appendChild).toHaveBeenCalledWith(rectangle)
  expect(rectangle.style.cssText).toContain("left:8px;top:16px;width:48px;height:24px;")
  expect(rectangle.style.cssText).toContain("border:3px solid " + palette.green.value)
  expect(rectangle.appendChild).toHaveBeenCalledWith(badge)
  expect(badge.textContent).toBe("5")
  expect(badge.style.cssText).toContain("background:" + palette.green.value)
  expect(badge.style.cssText).toContain("color:" + palette.green.foreground)
  drawing.clear()
  expect(shadow.replaceChildren).toHaveBeenCalledWith()
})
