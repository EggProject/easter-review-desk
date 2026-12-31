import { expect, it, vi } from "vitest"
import { config } from "@easter-review-desk/review-state/config"
import { CaptureError } from "@/lib/capture-errors/reason"

it("keeps availability and capture deadlines independent", async () => {
  vi.useFakeTimers()
  vi.stubGlobal("window", {
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
    postMessage: vi.fn(),
    location: { origin: "https://desk.example" },
    setTimeout, clearTimeout,
  })
  try {
    const { observeCaptureBridge } = await import("@/lib/capture-bridge")
    const { requestTabCapture } = await import("@/lib/capture-requests")
    const state = vi.fn()
    const stop = observeCaptureBridge(state)
    const { availabilityMs, requestMs } = config.capture
    if (availabilityMs > 0) vi.advanceTimersByTime(availabilityMs - 1)
    expect(state).not.toHaveBeenCalled()
    vi.advanceTimersByTime(Math.min(1, availabilityMs))
    expect(state).toHaveBeenCalledWith("missing")
    stop()
    const failure = vi.fn()
    const request = requestTabCapture().catch(failure)
    if (requestMs > 0) await vi.advanceTimersByTimeAsync(requestMs - 1)
    expect(failure).not.toHaveBeenCalled()
    await vi.advanceTimersByTimeAsync(Math.min(1, requestMs))
    await request
    expect(failure).toHaveBeenCalledExactlyOnceWith(expect.any(CaptureError))
    expect(failure).toHaveBeenCalledWith(expect.objectContaining({ reason: "timeout" }))
  } finally {
    vi.useRealTimers()
    vi.unstubAllGlobals()
  }
})
