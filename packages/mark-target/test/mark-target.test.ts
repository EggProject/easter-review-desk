import { afterEach, expect, it, vi } from "vitest"
import { draggedRect, targetAt } from "@easter-review-desk/mark-target/mark-target"

afterEach(() => { vi.unstubAllGlobals() })

it("keeps clicks below the area threshold and normalizes a reverse drag at the boundary", () => {
  const press = { id: 1, startX: 30, startY: 40, x: 30, y: 40 }
  expect(draggedRect(null, 0)).toBeNull()
  expect(draggedRect(press, 0)).toBeNull()
  const moved = { ...press, x: 27, y: 36 }
  expect(draggedRect(moved, 6)).toBeNull()
  expect(draggedRect(moved, 5)).toEqual({ left: 27, top: 36, width: 3, height: 4 })
})

it("selects only hits in the page body", () => {
  const button = {}
  const body = { contains: (element: unknown) => element === button }
  const elementFromPoint = vi.fn<() => object | null>()
    .mockReturnValueOnce(button).mockReturnValueOnce({}).mockReturnValueOnce(null)
  vi.stubGlobal("document", { body, elementFromPoint })
  expect(targetAt(12, 24)).toBe(button)
  expect(elementFromPoint).toHaveBeenCalledWith(12, 24)
  expect(targetAt(12, 24)).toBe(body)
  expect(targetAt(-1, -1)).toBe(body)
})
