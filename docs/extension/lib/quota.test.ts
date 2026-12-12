import { expect, test } from "vitest"
import { captureWait } from "./quota"

test("spaces the third start one second after the earlier start", () => {
  expect(captureWait([], 12)).toBe(0)
  expect(captureWait([12], 13)).toBe(0)
  expect(captureWait([12, 12], 13)).toBe(999)
  expect(captureWait([500, 12, 1], 1011)).toBe(1)
  expect(captureWait([12, 500], 1012)).toBe(0)
  expect(captureWait([100, 1100], 102)).toBe(998)
  expect(captureWait([1100, 1100], 102)).toBe(1998)
})
