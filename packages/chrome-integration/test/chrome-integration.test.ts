import { expect, it, vi } from "vitest"
import { isInstallEvent } from "@easter-review-desk/chrome-integration/chrome-integration"

it("keeps the worker installing until registration finishes", () => {
  const waitUntil = vi.fn()
  const event: unknown = Object.assign(new Event("install"), { waitUntil })
  const registration = Promise.resolve()
  expect(isInstallEvent(event)).toBe(true)
  if (isInstallEvent(event)) event.waitUntil(registration)
  expect(waitUntil).toHaveBeenCalledExactlyOnceWith(registration)
})

it("rejects events without an install lifetime", () => {
  for (const value of [undefined, null, 0, "install", false, {}, new Event("install"), { waitUntil: 1 }]) {
    expect(isInstallEvent(value)).toBe(false)
  }
})
