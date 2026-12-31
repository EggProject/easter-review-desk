import { expect, it, vi } from "vitest"
import { config } from "@/config"
import { CaptureError } from "@easter-review-desk/page-capture/capture-errors"
import { pageCapture } from "@easter-review-desk/page-capture/page-capture"
import { testTranslations } from "@easter-review-desk/i18n/testing"
import { renderToStaticMarkup } from "react-dom/server"
import { captureErrorText } from "@/lib/capture-errors/feedback"

it("renders an outstanding capture failure in the current language", async () => {
  await testTranslations("hu")
  const feedback = captureErrorText(new CaptureError("timeout"))
  expect(renderToStaticMarkup(feedback)).toBe("A bővítmény nem válaszolt időben.")
  await testTranslations("en")
  expect(renderToStaticMarkup(feedback)).toBe("The extension didn’t respond in time.")
})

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
    const capture = pageCapture(config.capture)
    const state = vi.fn()
    const stop = capture.observe(state)
    const { availabilityMs, requestMs } = config.capture
    if (availabilityMs > 0) vi.advanceTimersByTime(availabilityMs - 1)
    expect(state).not.toHaveBeenCalled()
    vi.advanceTimersByTime(Math.min(1, availabilityMs))
    expect(state).toHaveBeenCalledWith("missing")
    stop()
    const failure = vi.fn()
    const request = capture.request().catch(failure)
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
