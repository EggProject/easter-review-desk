import { describe, expect, it } from "@effect/vitest"
import { CaptureError, captureErrorText, captureReplyError } from "./reason"

describe("HTML capture error reasons", () => {
  const localCases = [
    ["timeout", "A bővítmény nem válaszolt időben."],
    ["empty", "A keretből most semmi nem látszik a képernyőn."],
    ["image", "A képet nem sikerült feldolgozni."],
  ] as const

  it.each(localCases)("explains %s", (reason, message) => {
    expect(captureErrorText(new CaptureError(reason))).toBe(message)
  })

  it("explains address refusal", () => {
    expect(captureErrorText(captureReplyError({ reviewDesk: "refused", id: "request" })))
      .toBe("A bővítmény ezt a címet nem szolgálja ki.")
  })

  it("explains the extension's inactive-tab code", () => {
    expect(captureErrorText(captureReplyError({ reviewDesk: "capture-failed", id: "request", error: "inactive" })))
      .toBe("A kép csak akkor készül el, ha ez a fül van elöl.")
  })

  it.each(["", "Inactive", "timeout", "No window with id", "MAX_CAPTURE_VISIBLE_TAB_CALLS_PER_SECOND"])(
    "uses the browser failure copy for extension error %j",
    (error) => {
      expect(captureErrorText(captureReplyError({ reviewDesk: "capture-failed", id: "request", error })))
        .toBe("A böngésző nem adott képet.")
    },
  )

  it("uses the browser failure copy for an unexpected rejection", () => {
    expect(captureErrorText(new Error("inactive"))).toBe("A böngésző nem adott képet.")
  })
})
