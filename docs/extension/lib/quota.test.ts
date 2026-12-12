import { expect, test } from "vitest"
import { captureWait } from "./quota"

test("spaces the third start 1050 ms after the earlier start", () => {
  expect(captureWait([], 12)).toBe(0)
  expect(captureWait([12], 13)).toBe(0)
  expect(captureWait([12, 12], 13)).toBe(1049)
  expect(captureWait([500, 12, 1], 1061)).toBe(1)
  expect(captureWait([12, 500], 1062)).toBe(0)
  expect(captureWait([100, 1150], 102)).toBe(1048)
  expect(captureWait([1150, 1150], 102)).toBe(2098)
})
