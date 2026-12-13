import { afterEach, beforeEach, expect, it, vi } from "vitest"
import { createCaptureRequests, type CaptureAnswer } from "./capture-requests"

const answer = { reviewDesk: "refused", id: "capture" } satisfies CaptureAnswer

beforeEach(() => {
  vi.useFakeTimers()
})

afterEach(() => {
  vi.useRealTimers()
})

it("settles the matching request on its first answer and clears its timer", () => {
  const requests = createCaptureRequests()
  const other = vi.fn()
  const settle = vi.fn()
  requests.register("other", other)
  requests.register(answer.id, settle)
  expect(vi.getTimerCount()).toBe(2)

  requests.receive(answer)

  expect(settle).toHaveBeenCalledExactlyOnceWith(answer)
  expect(other).not.toHaveBeenCalled()
  expect(vi.getTimerCount()).toBe(1)
})

it("leaves pending requests unchanged on an unknown id", () => {
  const requests = createCaptureRequests()
  const settle = vi.fn()
  requests.register(answer.id, settle)

  requests.receive({ ...answer, id: "unknown" })

  expect(settle).not.toHaveBeenCalled()
  expect(vi.getTimerCount()).toBe(1)
})

it("ignores a second answer for an already answered id", () => {
  const requests = createCaptureRequests()
  const settle = vi.fn()
  requests.register(answer.id, settle)

  requests.receive(answer)
  requests.receive({
    reviewDesk: "capture-failed",
    id: answer.id,
    error: "inactive",
  })

  expect(settle).toHaveBeenCalledExactlyOnceWith(answer)
})

it("settles an unanswered request as a timeout after 3000 ms", () => {
  const requests = createCaptureRequests()
  const settle = vi.fn()
  requests.register(answer.id, settle)

  vi.advanceTimersByTime(2999)
  expect(settle).not.toHaveBeenCalled()
  vi.advanceTimersByTime(1)
  expect(settle).toHaveBeenCalledExactlyOnceWith(null)

  requests.receive(answer)
  expect(settle).toHaveBeenCalledExactlyOnceWith(null)
})

it("clears every timer and request without settling on cleanup", () => {
  const requests = createCaptureRequests()
  const first = vi.fn()
  const second = vi.fn()
  requests.register(answer.id, first)
  requests.register("other", second)

  requests.clear()

  expect(vi.getTimerCount()).toBe(0)
  vi.advanceTimersByTime(3000)
  requests.receive(answer)
  requests.receive({ ...answer, id: "other" })
  expect(first).not.toHaveBeenCalled()
  expect(second).not.toHaveBeenCalled()
})
